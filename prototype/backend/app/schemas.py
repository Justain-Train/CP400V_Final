"""Request models with length limits (R-SEC-DATA-2). Unknown fields, such as prices sent by a
client, are ignored: totals are always computed on the server from menu_items.price_cents."""
import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,189}\.[^@\s]{1,63}$")

Status = Literal[
    "placed", "accepted", "rejected", "cancelled", "preparing", "ready_for_pickup", "picked_up", "delivered"
]


class _In(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="ignore")


def _email(value: str) -> str:
    value = value.strip().lower()
    if not EMAIL_RE.match(value):
        raise ValueError("Enter a valid email address")
    return value


class RegisterIn(_In):
    email: Annotated[str, Field(min_length=3, max_length=254)]
    password: Annotated[str, Field(min_length=8, max_length=72)]
    display_name: Annotated[str, Field(min_length=1, max_length=100)]

    _check_email = field_validator("email")(_email)

    @field_validator("password")
    @classmethod
    def _password_bytes(cls, value: str) -> str:
        # bcrypt only uses the first 72 bytes; refuse longer input rather than silently truncating
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 bytes")
        return value


class LoginIn(_In):
    email: Annotated[str, Field(min_length=3, max_length=254)]
    password: Annotated[str, Field(min_length=1, max_length=72)]

    _check_email = field_validator("email")(_email)


class OrderItemIn(_In):
    menu_item_id: Annotated[int, Field(gt=0, lt=2**31)]
    quantity: Annotated[int, Field(ge=1, le=20)]


class OrderIn(_In):
    restaurant_id: Annotated[int, Field(gt=0, lt=2**31)]
    items: Annotated[list[OrderItemIn], Field(min_length=1, max_length=20)]
    delivery_address: Annotated[str, Field(min_length=1, max_length=200)]
    note: Annotated[str | None, Field(max_length=500)] = None

    @field_validator("note")
    @classmethod
    def _empty_note_is_none(cls, value: str | None) -> str | None:
        return value or None


class QuoteIn(_In):
    restaurant_id: Annotated[int, Field(gt=0, lt=2**31)]
    items: Annotated[list[OrderItemIn], Field(min_length=1, max_length=20)]


class StatusIn(_In):
    status: Status


# Response models (FR2). image_path is a same-origin path to a bundled stock photo (/images/...), or null when the
# UI shows only the restaurant's colour block; image_alt is its alt text.
class RestaurantOut(BaseModel):
    id: int
    name: str
    cuisine: str
    address: str
    eta_min_minutes: int
    eta_max_minutes: int
    delivery_fee_cents: int
    accent_colour: str
    image_path: str | None = None
    image_alt: str | None = None


class MenuItemOut(BaseModel):
    id: int
    name: str
    description: str | None
    price_cents: int
    image_path: str | None = None
    image_alt: str | None = None


class MenuOut(BaseModel):
    restaurant: RestaurantOut
    items: list[MenuItemOut]
