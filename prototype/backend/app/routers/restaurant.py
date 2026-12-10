"""Restaurant view of orders (FR4). A restaurant account only ever sees its own restaurant's orders."""
from fastapi import APIRouter, Depends

from ..auth import CurrentUser, require_role
from ..db import get_conn
from ..orders_repo import load_orders

router = APIRouter(prefix="/restaurant", tags=["restaurant"])


@router.get("/orders")
def restaurant_orders(user: CurrentUser = Depends(require_role("restaurant")), conn=Depends(get_conn)):
    ids = [
        r["id"]
        for r in conn.execute(
            "SELECT id FROM orders WHERE restaurant_id = %s ORDER BY created_at DESC LIMIT 100",
            (user.restaurant_id,),
        ).fetchall()
    ]
    return load_orders(conn, ids)
