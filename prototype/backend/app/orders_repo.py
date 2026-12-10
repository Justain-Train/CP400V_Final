"""Order reads, pricing and the status machine shared by the order, restaurant, courier and admin
routers. All SQL is parameterized; no SQL text is ever built from request data."""
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from fastapi import HTTPException, status

from .auth import CurrentUser

HST_RATE = Decimal("0.13")  # Ontario HST, on subtotal + delivery fee
CLAIMABLE = ("accepted", "preparing", "ready_for_pickup")

# (from_status, to_status) -> role allowed to make the move via POST /orders/{id}/status.
# placed -> cancelled is the customer's move and goes through POST /orders/{id}/cancel.
TRANSITIONS: dict[tuple[str, str], str] = {
    ("placed", "accepted"): "restaurant",
    ("placed", "rejected"): "restaurant",
    ("accepted", "preparing"): "restaurant",
    ("preparing", "ready_for_pickup"): "restaurant",
    ("ready_for_pickup", "picked_up"): "courier",
    ("picked_up", "delivered"): "courier",
}


def tax_cents(subtotal_cents: int, delivery_fee_cents: int) -> int:
    return int((Decimal(subtotal_cents + delivery_fee_cents) * HST_RATE).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def price_items(conn, restaurant_id: int, items) -> tuple[dict, list[dict], int]:
    """Returns (restaurant row, priced lines, subtotal_cents). Prices come only from menu_items.
    Duplicate menu items in the request are merged."""
    restaurant = conn.execute(
        "SELECT id, name, eta_min_minutes, eta_max_minutes, delivery_fee_cents FROM restaurants WHERE id = %s",
        (restaurant_id,),
    ).fetchone()
    if restaurant is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Restaurant not found")

    quantities: dict[int, int] = {}
    for item in items:
        quantities[item.menu_item_id] = quantities.get(item.menu_item_id, 0) + item.quantity
    if any(q > 99 for q in quantities.values()):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Too many of one item")

    rows = conn.execute(
        "SELECT id, name, price_cents FROM menu_items"
        " WHERE restaurant_id = %s AND available AND id = ANY(%s)",
        (restaurant_id, list(quantities)),
    ).fetchall()
    found = {r["id"]: r for r in rows}
    missing = [i for i in quantities if i not in found]
    if missing:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            detail="Some items are not available from this restaurant",
        )
    lines = [
        {
            "menu_item_id": mid,
            "name": found[mid]["name"],
            "quantity": qty,
            "unit_price_cents": found[mid]["price_cents"],
            "line_total_cents": found[mid]["price_cents"] * qty,
        }
        for mid, qty in quantities.items()
    ]
    return restaurant, lines, sum(line["line_total_cents"] for line in lines)


def parse_order_id(order_id: str) -> UUID:
    try:
        return UUID(order_id)
    except ValueError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Order not found") from None


_ORDER_SQL = """
SELECT o.id, o.status, o.delivery_address, o.note,
       o.subtotal_cents, o.delivery_fee_cents, o.tax_cents, o.total_cents,
       o.eta_earliest, o.eta_latest, o.created_at, o.updated_at,
       o.restaurant_id, r.name AS restaurant_name, r.cuisine AS restaurant_cuisine,
       r.address AS restaurant_address, r.accent_colour AS restaurant_accent_colour,
       o.customer_id, cu.display_name AS customer_name,
       o.courier_id, co.display_name AS courier_name
FROM orders o
JOIN restaurants r ON r.id = o.restaurant_id
JOIN users cu ON cu.id = o.customer_id
LEFT JOIN users co ON co.id = o.courier_id
WHERE o.id = ANY(%s)
"""

_ITEMS_SQL = """
SELECT oi.order_id, oi.menu_item_id, m.name, oi.quantity, oi.unit_price_cents
FROM order_items oi JOIN menu_items m ON m.id = oi.menu_item_id
WHERE oi.order_id = ANY(%s)
ORDER BY m.id
"""

_EVENTS_SQL = """
SELECT e.order_id, e.from_status, e.to_status, e.created_at,
       e.actor_id, u.role AS actor_role, u.display_name AS actor_name
FROM order_events e JOIN users u ON u.id = e.actor_id
WHERE e.order_id = ANY(%s)
ORDER BY e.id
"""


def load_orders(conn, ids: list) -> list[dict]:
    """Full order objects for the given ids, in the same order as `ids`."""
    if not ids:
        return []
    rows = {r["id"]: r for r in conn.execute(_ORDER_SQL, (ids,)).fetchall()}
    items: dict = {}
    for r in conn.execute(_ITEMS_SQL, (ids,)).fetchall():
        items.setdefault(r["order_id"], []).append(
            {
                "menu_item_id": r["menu_item_id"],
                "name": r["name"],
                "quantity": r["quantity"],
                "unit_price_cents": r["unit_price_cents"],
                "line_total_cents": r["unit_price_cents"] * r["quantity"],
            }
        )
    events: dict = {}
    for r in conn.execute(_EVENTS_SQL, (ids,)).fetchall():
        events.setdefault(r["order_id"], []).append(
            {
                "from_status": r["from_status"],
                "to_status": r["to_status"],
                "created_at": r["created_at"],
                "actor": {"id": r["actor_id"], "role": r["actor_role"], "display_name": r["actor_name"]},
            }
        )
    out = []
    for oid in ids:
        o = rows.get(oid)
        if o is None:
            continue
        out.append(
            {
                "id": str(o["id"]),
                "status": o["status"],
                "restaurant": {
                    "id": o["restaurant_id"],
                    "name": o["restaurant_name"],
                    "cuisine": o["restaurant_cuisine"],
                    "address": o["restaurant_address"],
                    "accent_colour": o["restaurant_accent_colour"],
                },
                "customer": {"id": o["customer_id"], "display_name": o["customer_name"]},
                "courier": (
                    {"id": o["courier_id"], "display_name": o["courier_name"]} if o["courier_id"] is not None else None
                ),
                "delivery_address": o["delivery_address"],
                "note": o["note"],
                "items": items.get(oid, []),
                "subtotal_cents": o["subtotal_cents"],
                "delivery_fee_cents": o["delivery_fee_cents"],
                "tax_cents": o["tax_cents"],
                "total_cents": o["total_cents"],
                "eta_earliest": o["eta_earliest"],
                "eta_latest": o["eta_latest"],
                "created_at": o["created_at"],
                "updated_at": o["updated_at"],
                "events": events.get(oid, []),
            }
        )
    return out


def load_order(conn, order_id) -> dict:
    found = load_orders(conn, [order_id])
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Order not found")
    return found[0]


def can_view(user: CurrentUser, order_row: dict) -> bool:
    """Ownership rule for GET /orders/{id} (R-SEC-AUTH-4)."""
    if user.role == "admin":
        return True
    if user.role == "customer":
        return order_row["customer_id"] == user.id
    if user.role == "restaurant":
        return order_row["restaurant_id"] == user.restaurant_id
    if user.role == "courier":
        return order_row["courier_id"] == user.id
    return False


def lock_order(conn, order_id) -> dict:
    """SELECT ... FOR UPDATE so concurrent transitions on one order are serialized."""
    row = conn.execute(
        "SELECT id, status, customer_id, restaurant_id, courier_id FROM orders WHERE id = %s FOR UPDATE",
        (order_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Order not found")
    return row


def apply_transition(conn, order_row: dict, to_status: str, actor_id: int) -> None:
    """Writes the new status and its order_events row. Caller has already checked the move."""
    updated = conn.execute(
        "UPDATE orders SET status = %s, updated_at = now() WHERE id = %s AND status = %s",
        (to_status, order_row["id"], order_row["status"]),
    ).rowcount
    if updated != 1:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="The order changed; refresh and try again")
    conn.execute(
        "INSERT INTO order_events (order_id, actor_id, from_status, to_status) VALUES (%s, %s, %s, %s)",
        (order_row["id"], actor_id, order_row["status"], to_status),
    )


def illegal(from_status: str, to_status: str) -> HTTPException:
    return HTTPException(
        status.HTTP_409_CONFLICT,
        detail=f"Cannot change an order from {from_status} to {to_status}",
    )
