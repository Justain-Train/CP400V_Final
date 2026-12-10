"""Account and auth service (FR1)."""
from dataclasses import asdict

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Request, status

from ..auth import CurrentUser, create_token, get_current_user, hash_password, verify_password
from ..db import get_conn
from ..schemas import LoginIn, RegisterIn

router = APIRouter(prefix="/auth", tags=["auth"])


def _user_out(user) -> dict:
    data = asdict(user) if isinstance(user, CurrentUser) else user
    return {k: data[k] for k in ("id", "email", "role", "display_name", "restaurant_id")}


def _session(row: dict) -> dict:
    token, expires_in = create_token(row["id"], row["role"])
    return {"access_token": token, "token_type": "bearer", "expires_in": expires_in, "user": _user_out(row)}


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, request: Request, conn=Depends(get_conn)):
    """Self-registration always creates a customer; other roles are seeded only."""
    try:
        row = conn.execute(
            "INSERT INTO users (email, password_hash, role, display_name) VALUES (%s, %s, 'customer', %s)"
            " RETURNING id, email, role, display_name, restaurant_id",
            (body.email, hash_password(body.password), body.display_name),
        ).fetchone()
        conn.commit()
    except psycopg.errors.UniqueViolation:
        conn.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail="An account with this email already exists") from None
    request.scope.setdefault("state", {})["user_id"] = row["id"]
    return _session(row)


@router.post("/login")
def login(body: LoginIn, request: Request, conn=Depends(get_conn)):
    row = conn.execute(
        "SELECT id, email, password_hash, role, display_name, restaurant_id FROM users WHERE email = %s",
        (body.email,),
    ).fetchone()
    if not verify_password(body.password, row["password_hash"] if row else None):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Email or password is incorrect")
    request.scope.setdefault("state", {})["user_id"] = row["id"]
    return _session(row)


@router.get("/me")
def me(user: CurrentUser = Depends(get_current_user)):
    return _user_out(user)
