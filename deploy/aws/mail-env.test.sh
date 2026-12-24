#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
dir=$(mktemp -d)
trap 'rm -f "$dir/key.pem" "$dir/cert.pem" "$dir/actual" "$dir/bad"; rmdir "$dir"' EXIT
export SPRING_MAIL_HOST=smtp.example.test SPRING_MAIL_PORT=587 SPRING_MAIL_USERNAME=account
export SPRING_MAIL_PASSWORD='test=$password! with spaces' ALLOCA_INVITATIONS_FROM=calendar@example.test
openssl req -new -x509 -newkey rsa:3072 -nodes -days 1 -subj /CN=alloca-deploy \
    -keyout "$dir/key.pem" -out "$dir/cert.pem" 2>/dev/null
sealed=$(bash mail-env.sh | openssl cms -encrypt -binary -outform DER -aes-256-gcm "$dir/cert.pem" | base64 -w 0)
printf '%s' "$sealed" | base64 -d | openssl cms -decrypt -binary -inform DER \
    -inkey "$dir/key.pem" -out "$dir/actual"
grep -Fxq "SPRING_MAIL_PASSWORD=$SPRING_MAIL_PASSWORD" "$dir/actual"
grep -Fxq 'SPRING_MAIL_TEST_CONNECTION=true' "$dir/actual"
[[ $(wc -l <"$dir/actual") -eq 6 ]]
for bad in 'SPRING_MAIL_PORT=65536' 'SPRING_MAIL_PORT=abc' 'ALLOCA_INVITATIONS_FROM=' $'SPRING_MAIL_PASSWORD=a\nOTHER_VAR=x' $'SPRING_MAIL_HOST=a\rb'; do
    if env "$bad" bash mail-env.sh >"$dir/bad" 2>/dev/null; then exit 1; fi
    [[ ! -s "$dir/bad" ]]
done
echo "SMTP environment transport and validation passed"
