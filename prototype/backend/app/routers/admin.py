"""Admin and support service (FR8): read-only views. Password hashes are never returned."""
from typing import Literal

from fastapi import APIRouter, Depends, Query

from ..auth import require_role
from ..db import get_conn
from ..orders_repo import load_orders

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_role("admin"))])

StatusFilter = Literal[
    "placed", "accepted", "rejected", "cancelled", "preparing", "ready_for_pickup", "picked_up", "delivered"
]


@router.get("/orders")
def all_orders(status: StatusFilter | None = Query(default=None), conn=Depends(get_conn)):
    ids = [
        r["id"]
        for r in conn.execute(
            "SELECT id FROM orders WHERE (%(status)s::text IS NULL OR status = %(status)s::text)"
            " ORDER BY created_at DESC LIMIT 200",
            {"status": status},
        ).fetchall()
    ]
    return load_orders(conn, ids)


@router.get("/users")
def all_users(conn=Depends(get_conn)):
    return conn.execute(
        "SELECT u.id, u.email, u.role, u.display_name, u.restaurant_id, r.name AS restaurant_name, u.created_at"
        " FROM users u LEFT JOIN restaurants r ON r.id = u.restaurant_id ORDER BY u.id"
    ).fetchall()
