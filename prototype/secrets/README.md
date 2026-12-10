# secrets/

Generated locally by `scripts/generate-secrets.sh` (or `scripts/generate-secrets.ps1`). The `*.txt` files are
gitignored and must never be committed. Compose mounts them under `/run/secrets/` in the containers.

| File | Used by |
|---|---|
| `postgres_password.txt` | `db` superuser (`postgres`) |
| `app_db_password.txt` | `db` init (creates `app_user`) and `backend` |
| `jwt_secret.txt` | `backend` token signing key (HS256) |
