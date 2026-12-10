"""Settings read from the environment. Secrets are read from files named by *_FILE variables
(Compose secrets under /run/secrets) and are never logged."""
import os
from functools import lru_cache


def _read_secret(var: str) -> str:
    path = os.environ.get(var)
    if not path:
        raise RuntimeError(f"{var} is not set")
    with open(path, encoding="utf-8") as fh:
        value = fh.read().strip()
    if not value:
        raise RuntimeError(f"{var} points to an empty file")
    return value


class Settings:
    def __init__(self) -> None:
        self.db_host = os.environ.get("DB_HOST", "db")
        self.db_port = int(os.environ.get("DB_PORT", "5432"))
        self.db_name = os.environ.get("DB_NAME", "hatch")
        self.db_user = os.environ.get("DB_USER", "app_user")
        self.db_password = _read_secret("DB_PASSWORD_FILE")
        self.jwt_secret = _read_secret("JWT_SECRET_FILE")
        self.token_minutes = 60
        # Optional: only used to create the demo accounts when the users table is empty
        self.demo_password = os.environ.get("DEMO_PASSWORD", "")

    def __repr__(self) -> str:  # never expose secret values, even by accident
        return f"Settings(db={self.db_user}@{self.db_host}:{self.db_port}/{self.db_name})"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
