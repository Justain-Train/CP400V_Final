"""Restaurant and menu service (FR2)."""
from fastapi import APIRouter, Depends, HTTPException, status

from ..auth import get_current_user
from ..db import get_conn

router = APIRouter(prefix="/restaurants", tags=["restaurants"], dependencies=[Depends(get_current_user)])


@router.get("")
def list_restaurants(conn=Depends(get_conn)):
    return conn.execute(
        "SELECT id, name, cuisine, address, eta_min_minutes, eta_max_minutes, delivery_fee_cents, accent_colour"
        " FROM restaurants ORDER BY name"
    ).fetchall()


@router.get("/{restaurant_id}/menu")
def menu(restaurant_id: int, conn=Depends(get_conn)):
    if not 0 < restaurant_id < 2**31:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Restaurant not found")
    restaurant = conn.execute(
        "SELECT id, name, cuisine, address, eta_min_minutes, eta_max_minutes, delivery_fee_cents, accent_colour"
        " FROM restaurants WHERE id = %s",
        (restaurant_id,),
    ).fetchone()
    if restaurant is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Restaurant not found")
    items = conn.execute(
        "SELECT id, name, description, price_cents FROM menu_items"
        " WHERE restaurant_id = %s AND available ORDER BY id",
        (restaurant_id,),
    ).fetchall()
    return {"restaurant": restaurant, "items": items}
