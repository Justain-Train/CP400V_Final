#!/bin/sh
# Creates random values for the three Compose secrets in ../secrets/.
# Existing files are kept unless --force is given. Values are never printed.
set -eu

FORCE=0
[ "${1:-}" = "--force" ] && FORCE=1

DIR="$(cd "$(dirname "$0")/.." && pwd)/secrets"
mkdir -p "$DIR"
umask 077

gen() {
  # 32 random bytes, URL-safe characters only (no quotes or shell metacharacters)
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | cut -c1-40
  else
    LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 40
  fi
}

for name in postgres_password app_db_password jwt_secret; do
  file="$DIR/$name.txt"
  if [ -s "$file" ] && [ "$FORCE" -eq 0 ]; then
    echo "kept     secrets/$name.txt (use --force to replace)"
  else
    printf '%s' "$(gen)" > "$file"
    echo "created  secrets/$name.txt"
  fi
done
