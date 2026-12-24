#!/usr/bin/env bash
# Stream the five environment secrets directly to OpenSSL. Never print this stream in CI.
set -euo pipefail
keys=(SPRING_MAIL_HOST SPRING_MAIL_PORT SPRING_MAIL_USERNAME SPRING_MAIL_PASSWORD ALLOCA_INVITATIONS_FROM)
for key in "${keys[@]}"; do
    value=${!key:-}
    if [[ -z "$value" || "$value" == *$'\n'* || "$value" == *$'\r'* ]]; then
        echo "Missing or invalid $key" >&2
        exit 1
    fi
done
[[ "$SPRING_MAIL_PORT" =~ ^[1-9][0-9]{0,4}$ && "$SPRING_MAIL_PORT" -le 65535 ]] || exit 1
for key in "${keys[@]}"; do
    printf '%s=%s\n' "$key" "${!key}"
done
echo SPRING_MAIL_TEST_CONNECTION=true
