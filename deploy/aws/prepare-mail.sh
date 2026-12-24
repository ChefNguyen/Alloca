#!/usr/bin/env bash
set -euo pipefail
[[ "$1" =~ ^[0-9]+-[0-9]+$ ]]
umask 077
dir=/run/alloca-mail-$1
mkdir "$dir"
# Remove any abandoned key if the deployment is interrupted before Docker starts.
systemd-run --quiet --on-active=30m /usr/bin/rm -f "$dir/key.pem"
openssl req -new -x509 -newkey rsa:3072 -nodes -days 1 -subj /CN=alloca-deploy \
    -keyout "$dir/key.pem" 2>/dev/null
