#!/usr/bin/env bash
# Seeds the development database configured in backend/.env (or backend/env).
# Credentials are read from the file and passed to psql through PG* variables, never printed.
set -euo pipefail

cd "$(dirname "$0")/.."
seed_files=(-f scripts/dev-seed.sql)
case "${1-}" in
  "") ;;
  --workspace) seed_files+=(-f scripts/report-demo-seed.sql) ;;
  *) echo "Usage: $0 [--workspace]" >&2; exit 2 ;;
esac
[ "$#" -le 1 ] || { echo "Usage: $0 [--workspace]" >&2; exit 2; }

ENV_FILE=""
for candidate in .env env; do
  [ -f "$candidate" ] && ENV_FILE="$candidate" && break
done
[ -n "$ENV_FILE" ] || { echo "backend/.env (or backend/env) not found" >&2; exit 1; }

PSQL="$(command -v psql || true)"
[ -n "$PSQL" ] || PSQL=/usr/local/opt/libpq/bin/psql
[ -x "$PSQL" ] || { echo "psql not found; install it with 'brew install libpq'" >&2; exit 1; }

eval "$(python3 -I - "$ENV_FILE" <<'PY'
import re, shlex, sys
from urllib.parse import parse_qs, urlparse

values = {}
for line in open(sys.argv[1], encoding="utf-8"):
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        key, _, value = line.partition("=")
        values[key.strip()] = value.strip().strip('"').strip("'")

def db_setting(suffix):
    return values.get("DB_" + suffix) or values["SUPABASE_DB_" + suffix]

url = urlparse(re.sub(r"^jdbc:", "", db_setting("URL")))
options = parse_qs(url.query)
exports = {
    "PGHOST": url.hostname,
    "PGPORT": str(url.port or 5432),
    "PGDATABASE": url.path.lstrip("/") or "postgres",
    "PGUSER": db_setting("USERNAME"),
    "PGPASSWORD": db_setting("PASSWORD"),
    "PGSSLMODE": options.get("sslmode", ["prefer" if url.hostname in ("localhost", "127.0.0.1", "::1") else "require"])[0],
}
if "sslrootcert" in options:
    exports["PGSSLROOTCERT"] = options["sslrootcert"][0]
for name, value in exports.items():
    print(f"export {name}={shlex.quote(value)}")
PY
)"

"$PSQL" -X -v ON_ERROR_STOP=1 --single-transaction "${seed_files[@]}"
"$PSQL" -X -v ON_ERROR_STOP=1 -c "select username, role, is_active, length(password_hash) as hash_len from users order by username;"
