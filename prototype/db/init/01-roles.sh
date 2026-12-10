#!/bin/sh
# Runs once, on the first start of an empty pgdata volume (official postgres entrypoint).
# Creates the least-privilege application role. The password is read from the Compose
# secret file and passed to psql as a variable on stdin, so it never appears in argv or logs.
set -eu

APP_DB_PASSWORD="$(cat "${APP_DB_PASSWORD_FILE:-/run/secrets/app_db_password}")"

psql -v ON_ERROR_STOP=1 -q --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_pw="$APP_DB_PASSWORD" -v db_name="$POSTGRES_DB" <<'SQL'
CREATE ROLE app_user LOGIN PASSWORD :'app_pw'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
REVOKE ALL ON DATABASE :"db_name" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db_name" TO app_user;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO app_user;
SQL

unset APP_DB_PASSWORD
echo "01-roles: app_user created"
