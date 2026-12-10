"""Order service (FR3, FR6) and the shared status endpoint (FR4, FR7)."""
import re
import uuid

import psycopg
from fastapi import APIRouter, Depends, Header, HTTPException, Response, status

from ..auth import CurrentUser, get_current_user, require_role
from ..db import get_conn
from ..orders_repo import (
    TRANSITIONS,
    apply_transition,
    can_view,
    illegal,
    load_order,
    load_orders,
    lock_order,
    parse_order_id,
    price_items,
    tax_cents,
)
from ..schemas import OrderIn, QuoteIn, StatusIn

router = APIRouter(prefix="/orders", tags=["orders"])

IDEMPOTENCY_KEY_RE = re.compile(r"^[A-Za-z0-9_\-:.]{8,100}$")


def _totals(subtotal: int, fee: int) -> dict:
    tax = tax_cents(subtotal, fee)
    return {"subtotal_cents": subtotal, "delivery_fee_cents": fee, "tax_cents": tax, "total_cents": subtotal + fee + tax}


@router.post("/quote")
def quote(body: QuoteIn, user: CurrentUser = Depends(require_role("customer")), conn=Depends(get_conn)):
    """Checkout preview: the same server-side pricing and arrival rule as POST /orders, nothing stored."""
    restaurant, lines, subtotal = price_items(conn, body.restaurant_id, body.items)
    eta = conn.execute(
        "SELECT now() + make_interval(mins => %s) AS eta_earliest, now() + make_interval(mins => %s) AS eta_latest",
        (restaurant["eta_min_minutes"], restaurant["eta_max_minutes"]),
    ).fetchone()
    return {"restaurant_id": restaurant["id"], "items": lines, **_totals(subtotal, restaurant["delivery_fee_cents"]), **eta}


def _existing(conn, customer_id: int, key: str):
    row = conn.execute(
        "SELECT id FROM orders WHERE customer_id = %s AND idempotency_key = %s",
        (customer_id, key),
    ).fetchone()
    return row["id"] if row else None


@router.post("", status_code=status.HTTP_201_CREATED)
def place_order(
    body: OrderIn,
    response: Response,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: CurrentUser = Depends(require_role("customer")),
    conn=Depends(get_conn),
):
    if not idempotency_key or not IDEMPOTENCY_KEY_RE.match(idempotency_key):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            detail="Idempotency-Key header is required (8 to 100 letters, digits, '-', '_', ':' or '.')",
        )

    # A repeat with the same key returns the original order instead of creating a second one
    existing = _existing(conn, user.id, idempotency_key)
    if existing is not None:
        response.status_code = status.HTTP_200_OK
        response.headers["Idempotent-Replayed"] = "true"
        return load_order(conn, existing)

    restaurant, lines, subtotal = price_items(conn, body.restaurant_id, body.items)
    totals = _totals(subtotal, restaurant["delivery_fee_cents"])
    order_id = uuid.uuid4()
    try:
        with conn.transaction():
            conn.execute(
                "INSERT INTO orders (id, customer_id, restaurant_id, status, delivery_address, note,"
                " subtotal_cents, delivery_fee_cents, tax_cents, total_cents, eta_earliest, eta_latest,"
                " idempotency_key)"
                " VALUES (%s, %s, %s, 'placed', %s, %s, %s, %s, %s, %s,"
                " now() + make_interval(mins => %s), now() + make_interval(mins => %s), %s)",
                (
                    order_id, user.id, restaurant["id"], body.delivery_address, body.note,
                    totals["subtotal_cents"], totals["delivery_fee_cents"], totals["tax_cents"], totals["total_cents"],
                    restaurant["eta_min_minutes"], restaurant["eta_max_minutes"], idempotency_key,
                ),
            )
            with conn.cursor() as cur:
                cur.executemany(
                    "INSERT INTO order_items (order_id, menu_item_id, quantity, unit_price_cents) VALUES (%s, %s, %s, %s)",
                    [(order_id, ln["menu_item_id"], ln["quantity"], ln["unit_price_cents"]) for ln in lines],
                )
            conn.execute(
                "INSERT INTO order_events (order_id, actor_id, from_status, to_status) VALUES (%s, %s, NULL, 'placed')",
                (order_id, user.id),
            )
    except psycopg.errors.UniqueViolation:
        # Two requests with the same key raced; the other one won. Return its order.
        conn.rollback()
        existing = _existing(conn, user.id, idempotency_key)
        if existing is None:
            raise
        response.status_code = status.HTTP_200_OK
        response.headers["Idempotent-Replayed"] = "true"
        return load_order(conn, existing)
    conn.commit()
    return load_order(conn, order_id)


@router.get("/mine")
def my_orders(user: CurrentUser = Depends(require_role("customer")), conn=Depends(get_conn)):
    ids = [
        r["id"]
        for r in conn.execute(
            "SELECT id FROM orders WHERE customer_id = %s ORDER BY created_at DESC LIMIT 100", (user.id,)
        ).fetchall()
    ]
    return load_orders(conn, ids)


@router.get("/{order_id}")
def get_order(order_id: str, user: CurrentUser = Depends(get_current_user), conn=Depends(get_conn)):
    oid = parse_order_id(order_id)
    row = conn.execute(
        "SELECT id, customer_id, restaurant_id, courier_id FROM orders WHERE id = %s", (oid,)
    ).fetchone()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Order not found")
    if not can_view(user, row):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="This order belongs to someone else")
    return load_order(conn, oid)


@router.post("/{order_id}/cancel")
def cancel_order(order_id: str, user: CurrentUser = Depends(require_role("customer")), conn=Depends(get_conn)):
    oid = parse_order_id(order_id)
    with conn.transaction():
        row = lock_order(conn, oid)
        if row["customer_id"] != user.id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="This order belongs to someone else")
        if row["status"] != "placed":
            raise illegal(row["status"], "cancelled")
        apply_transition(conn, row, "cancelled", user.id)
    conn.commit()
    return load_order(conn, oid)


@router.post("/{order_id}/status")
def update_status(
    order_id: str,
    body: StatusIn,
    user: CurrentUser = Depends(require_role("restaurant", "courier")),
    conn=Depends(get_conn),
):
    oid = parse_order_id(order_id)
    with conn.transaction():
        row = lock_order(conn, oid)
        if user.role == "restaurant" and row["restaurant_id"] != user.restaurant_id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="This order belongs to another restaurant")
        if user.role == "courier" and row["courier_id"] != user.id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="This delivery is not assigned to you")
        if TRANSITIONS.get((row["status"], body.status)) != user.role:
            raise illegal(row["status"], body.status)
        apply_transition(conn, row, body.status, user.id)
    conn.commit()
    return load_order(conn, oid)
