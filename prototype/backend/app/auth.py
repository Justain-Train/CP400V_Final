"""Authentication and authorization (R-SEC-AUTH-1..3): bcrypt hashes, HS256 tokens with a
60-minute expiry signed with the key from the jwt_secret Compose secret, and role checks."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import get_settings
from .db import get_conn

ALGORITHM = "HS256"
BCRYPT_ROUNDS = 12
# Used so that a login for an unknown email costs the same time as one for a known email
_DUMMY_HASH = bcrypt.hashpw(b"timing-equaliser", bcrypt.gensalt(rounds=BCRYPT_ROUNDS))

_bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class CurrentUser:
    id: int
    email: str
    role: str
    display_name: str
    restaurant_id: int | None


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=BCRYPT_ROUNDS)).decode("ascii")


def verify_password(password: str, password_hash: str | None) -> bool:
    candidate = password.encode("utf-8")
    if password_hash is None:
        bcrypt.checkpw(candidate, _DUMMY_HASH)
        return False
    return bcrypt.checkpw(candidate, password_hash.encode("ascii"))


def create_token(user_id: int, role: str) -> tuple[str, int]:
    s = get_settings()
    now = datetime.now(timezone.utc)
    expires_in = s.token_minutes * 60
    payload = {"sub": str(user_id), "role": role, "iat": now, "exp": now + timedelta(seconds=expires_in)}
    return jwt.encode(payload, s.jwt_secret, algorithm=ALGORITHM), expires_in


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail=detail, headers={"WWW-Authenticate": "Bearer"})


def get_current_user(
    request: Request,
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    conn=Depends(get_conn),
) -> CurrentUser:
    if creds is None or creds.scheme.lower() != "bearer":
        raise _unauthorized("Not signed in")
    try:
        payload = jwt.decode(
            creds.credentials,
            get_settings().jwt_secret,
            algorithms=[ALGORITHM],
            options={"require": ["exp", "iat", "sub"]},
        )
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, ValueError, KeyError):
        raise _unauthorized("Session expired or invalid. Please sign in again.") from None

    # Load the user on every request so a changed role or a removed account takes effect at once
    row = conn.execute(
        "SELECT id, email, role, display_name, restaurant_id FROM users WHERE id = %s",
        (user_id,),
    ).fetchone()
    if row is None:
        raise _unauthorized("Session expired or invalid. Please sign in again.")
    request.scope.setdefault("state", {})["user_id"] = row["id"]
    return CurrentUser(**row)


def require_role(*roles: str):
    """Dependency factory: 403 unless the signed-in user has one of the given roles."""

    def checker(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Your role cannot do this")
        return user

    return checker
