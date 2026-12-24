#!/usr/bin/env bash
set -euo pipefail

image=${1:?ECR image required}
region=${2:?AWS region required}
current=alloca-backend
previous=alloca-backend-previous

[[ "$image" =~ ^[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com/[a-z0-9._/-]+:[0-9a-f]{40}$ ]]
[[ "$region" =~ ^[a-z0-9-]+$ ]]
test -s /etc/alloca/backend.env
test -s /etc/alloca/rds-global-bundle.pem

mail_args=()
if [[ -n "${3:-}" ]]; then
    [[ "$3" =~ ^[0-9]+-[0-9]+$ ]]
    dir=/run/alloca-mail-$3
    umask 077
    trap 'rm -f "$dir/key.pem" "$dir/mail.env"; rmdir "$dir" || true' EXIT
    printf '%s' "$4" | base64 -d | openssl cms -decrypt -binary -inform DER \
        -inkey "$dir/key.pem" -out "$dir/mail.env"
    rm -f "$dir/key.pem"
    mail_args=(--env-file "$dir/mail.env")
fi

exec 9>/run/lock/alloca-backend-deploy.lock
flock -w 30 9
aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "${image%%/*}"
docker pull "$image"

if docker container inspect "$current" >/dev/null 2>&1; then
    if docker container inspect "$previous" >/dev/null 2>&1; then
        docker rm "$previous"
    fi
    docker stop "$current"
    docker rename "$current" "$previous"
fi

rollback() {
    if docker container inspect "$current" >/dev/null 2>&1; then
        docker rm -f "$current"
    fi
    if docker container inspect "$previous" >/dev/null 2>&1; then
        docker rename "$previous" "$current"
        docker start "$current"
    fi
}

if docker run --detach --name "$current" --restart unless-stopped --network host \
        --env-file /etc/alloca/backend.env "${mail_args[@]}" \
        --mount type=bind,source=/etc/alloca/rds-global-bundle.pem,target=/etc/alloca/rds-global-bundle.pem,readonly \
        --log-opt max-size=10m --log-opt max-file=3 "$image"; then
    for attempt in {1..36}; do
        status=$(curl --silent --max-time 3 --output /dev/null --write-out '%{http_code}' \
            http://127.0.0.1:8080/api/v1/auth/me) || status=000
        if [[ "$status" == 401 ]]; then
            echo "Backend accepted requests after application startup."
            if [[ ${#mail_args[@]} -gt 0 ]]; then
                echo "SMTP connection check enabled at startup."
            fi
            docker logs "$current" 2>&1 | grep -Eo '(now at version v|Current version of schema "public": )[0-9]+' | tail -1 || true
            exit 0
        fi
        sleep 5
    done
fi

echo 'Backend did not start successfully. Rolling back to the previous container.' >&2
rollback
exit 1
