"""Delivery and tracking service for couriers (FR5, FR7)."""
from fastapi import APIRouter, Depends, HTTPException, status

from ..auth import CurrentUser, require_role
from ..db import get_conn
from ..orders_repo import CLAIMABLE, load_order, load_orders, parse_order_id

router = APIRouter(tags=["courier"])


@router.get("/courier/available")
def available(user: CurrentUser = Depends(require_role("courier")), conn=Depends(get_conn)):
    ids = [
        r["id"]
        for r in conn.execute(
            "SELECT id FROM orders WHERE courier_id IS NULL AND status = ANY(%s) ORDER BY created_at LIMIT 100",
            (list(CLAIMABLE),),
        ).fetchall()
    ]
    return load_orders(conn, ids)


@router.get("/courier/orders")
def my_deliveries(user: CurrentUser = Depends(require_role("courier")), conn=Depends(get_conn)):
    ids = [
        r["id"]
        for r in conn.execute(
            "SELECT id FROM orders WHERE courier_id = %s ORDER BY created_at DESC LIMIT 100", (user.id,)
        ).fetchall()
    ]
    return load_orders(conn, ids)


@router.post("/orders/{order_id}/claim")
def claim(order_id: str, user: CurrentUser = Depends(require_role("courier")), conn=Depends(get_conn)):
    oid = parse_order_id(order_id)
    # Row-level guard: only one courier can win, even if two claim at the same moment
    claimed = conn.execute(
        "UPDATE orders SET courier_id = %s, updated_at = now()"
        " WHERE id = %s AND courier_id IS NULL AND status = ANY(%s) RETURNING id",
        (user.id, oid, list(CLAIMABLE)),
    ).fetchone()
    if claimed is None:
        row = conn.execute("SELECT status, courier_id FROM orders WHERE id = %s", (oid,)).fetchone()
        conn.rollback()
        if row is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Order not found")
        if row["courier_id"] is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, detail="Another courier already took this delivery")
        raise HTTPException(status.HTTP_409_CONFLICT, detail=f"An order that is {row['status']} cannot be claimed")
    conn.commit()
    return load_order(conn, oid)
