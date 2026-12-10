"""Hatch prototype: host-side smoke, lifecycle, security and persistence tests (PRD Section 8).

Run from the repo root once the stack is up (`cd prototype; docker compose up -d --build`):

    python -m pip install -r tests/requirements.txt
    python tests/smoke_test.py                       # everything, including docker compose down / up -d
    python tests/smoke_test.py --skip-persistence    # quick run, the stack is left untouched
    python tests/smoke_test.py --dry-run             # print the configuration and the check list only

The demo password is read from prototype/.env (DEMO_PASSWORD) at runtime and is never printed. Every secret the run
knows about (DEMO_PASSWORD, prototype/secrets/*.txt, issued tokens, the password of the throwaway customer) is
redacted from the output and searched for in the logs and in the files under prototype/.

Prints a PASS/FAIL table, ends with "ALL PASS" when nothing failed, and exits 0; any failure exits 1;
a setup problem (no .env, no DEMO_PASSWORD) exits 2.
"""
from __future__ import annotations

import argparse
import json
import re
import secrets as pysecrets
import sys
import time
import uuid
from decimal import Decimal
from pathlib import Path
from typing import Any

try:
    import requests  # noqa: F401  (imported here only to give a clear message when it is missing)
except ImportError:
    sys.exit("The 'requests' package is missing: python -m pip install -r tests/requirements.txt")

from _support import (
    Api,
    CheckFailed,
    Compose,
    Runner,
    SecretBox,
    ensure,
    half_up,
    port_open,
    read_env_file,
    scan_for_secrets,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
SERVICES = ("frontend", "backend", "db")
HST = Decimal("0.13")
LIFECYCLE = ["placed", "accepted", "preparing", "ready_for_pickup", "picked_up", "delivered"]
PLACEHOLDER_PASSWORDS = {"change-me", "changeme", "placeholder", "example"}

# (key, title, needs docker). Order matters: logs are read before `docker compose down` removes the containers,
# and the persistence check runs last because it restarts the stack.
CHECKS = [
    ("S8-1", "Services running and healthy (docker compose ps)", True),
    ("S8-2", "Frontend serves the login page (and SPA deep links)", False),
    ("SEC-HDR", "Nginx security headers and strict CSP", False),
    ("S8-3", "Frontend reaches backend: GET /api/health", False),
    ("AUTH", "Demo login for every role; no token gives 401", False),
    ("S8-4", "Customer places an order; My orders lists it as placed", False),
    ("TOTALS", "Server totals: subtotal + fee + 13% HST (half-up) = total", False),
    ("IDEM", "Same Idempotency-Key returns the same order id", False),
    ("LIFE", "Lifecycle placed -> delivered across customer, restaurant, courier, admin", False),
    ("409", "Illegal status transitions return 409", False),
    ("403-CUST", "Customer cannot read or cancel another customer's order", False),
    ("403-REST", "Restaurant cannot change another restaurant's order", False),
    ("CANCEL", "Owner cancels a placed order; cancelling again is 409", False),
    ("S8-6", "JSON logs (Nginx step 2, backend steps 3-4) without tokens or passwords", True),
    ("NET-5432", "db publishes no port; host port 5432 is closed; only frontend on 127.0.0.1:<HATCH_HTTP_PORT>", True),
    ("PRIV-UID", "docker compose exec backend id -u is not 0", True),
    ("SECRETS", "No real secret in prototype/ (excluding secrets/ and .env)", False),
    ("S8-5", "Order persists across docker compose down / up -d", True),
]


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Hatch prototype smoke, lifecycle, security and persistence tests.")
    p.add_argument("--base-url", default=None, help="frontend URL (default http://localhost:<HATCH_HTTP_PORT from prototype/.env, else 8080>)")
    p.add_argument("--prototype-dir", type=Path, default=REPO_ROOT / "prototype",
                   help="folder with compose.yaml; docker compose runs here (default: <repo>/prototype)")
    p.add_argument("--env-file", type=Path, default=None, help="file with DEMO_PASSWORD (default: <prototype-dir>/.env)")
    p.add_argument("--customer-email", default="customer@hatch.test")
    p.add_argument("--restaurant-email", default="spadina@hatch.test",
                   help="restaurant account whose restaurant receives the test orders")
    p.add_argument("--other-restaurant-email", default="danforth@hatch.test",
                   help="a second restaurant account, used for the 403 check")
    p.add_argument("--courier-email", default="courier@hatch.test")
    p.add_argument("--admin-email", default="admin@hatch.test")
    p.add_argument("--skip-persistence", action="store_true", help="skip S8-5 (no docker compose down / up)")
    p.add_argument("--skip-docker", action="store_true", help="skip every check that calls docker (API checks only)")
    p.add_argument("--scan-build-output", action="store_true",
                   help="also scan gitignored build output (node_modules/, dist/) in the secret scan")
    p.add_argument("--up-timeout", type=float, default=180, help="seconds to wait for healthy after up -d")
    p.add_argument("--dry-run", action="store_true", help="print the configuration and the checks, run nothing")
    p.add_argument("-v", "--verbose", action="store_true", help="print tracebacks for unexpected errors")
    return p.parse_args()


def as_list(body: Any) -> list:
    if isinstance(body, list):
        return body
    if isinstance(body, dict):
        for key in ("orders", "items", "results", "data"):
            if isinstance(body.get(key), list):
                return body[key]
    raise CheckFailed(f"expected a JSON list, got {type(body).__name__}")


def ids_of(body: Any) -> set[str]:
    return {str(o.get("id")) for o in as_list(body) if isinstance(o, dict)}


def find(body: Any, order_id: str) -> dict | None:
    return next((o for o in as_list(body) if isinstance(o, dict) and str(o.get("id")) == order_id), None)


class Suite:
    def __init__(self, args: argparse.Namespace, demo_password: str, box: SecretBox) -> None:
        self.args = args
        self.pw = demo_password
        self.box = box
        self.api = Api(args.base_url, box)
        self.compose = Compose(args.prototype_dir)
        self.tok: dict[str, str] = {}  # role -> token
        self.me: dict[str, dict] = {}  # role -> /auth/me body
        self.restaurant: dict | None = None  # the restaurant row the test orders go to
        self.menu: list[dict] = []
        self.order_ids: dict[str, str] = {}  # purpose -> order id
        self.orders: dict[str, dict] = {}

    # ---------------------------------------------------------------- helpers
    def need(self, *roles: str) -> None:
        for role in roles:
            ensure(role in self.tok, f"prerequisite failed: no {role} token (see AUTH)")

    def need_order(self, purpose: str) -> str:
        ensure(purpose in self.order_ids, f"prerequisite failed: no '{purpose}' order")
        return self.order_ids[purpose]

    def load_menu(self) -> None:
        if self.menu:
            return
        self.need("customer", "restaurant")
        rid = self.me["restaurant"].get("restaurant_id")
        ensure(rid is not None, "restaurant account has no restaurant_id in /auth/me")
        rows = as_list(self.api.expect(self.api.get("/api/restaurants", self.tok["customer"]), 200, "GET /restaurants"))
        self.restaurant = next((r for r in rows if r.get("id") == rid), None)
        ensure(self.restaurant is not None, f"restaurant {rid} of the restaurant account is not in GET /restaurants")
        body = self.api.expect(self.api.get(f"/api/restaurants/{rid}/menu", self.tok["customer"]), 200, "GET menu")
        items = body.get("items") if isinstance(body, dict) else body
        self.menu = [i for i in as_list(items) if i.get("available", True)]
        ensure(len(self.menu) >= 2, f"restaurant {rid} has fewer than 2 available menu items")

    def place(self, purpose: str, key: str | None = None, token_role: str = "customer",
              extra_item: dict | None = None, extra_body: dict | None = None, expect: int = 201) -> dict:
        self.need(token_role)
        self.load_menu()
        items = [{"menu_item_id": self.menu[0]["id"], "quantity": 2, **(extra_item or {})},
                 {"menu_item_id": self.menu[1]["id"], "quantity": 1, **(extra_item or {})}]
        body = {"restaurant_id": self.restaurant["id"], "items": items,
                "delivery_address": "100 Queen St W, Toronto, ON", "note": f"smoke test: {purpose}", **(extra_body or {})}
        resp = self.api.post("/api/orders", self.tok[token_role], json_body=body,
                             headers={"Idempotency-Key": key or f"smoke-{uuid.uuid4().hex}"})
        order = self.api.expect(resp, expect, f"POST /orders ({purpose})")
        ensure(isinstance(order, dict) and order.get("id"), f"POST /orders ({purpose}): no order id in response")
        self.order_ids[purpose] = str(order["id"])
        self.orders[purpose] = order
        return order

    def set_status(self, role: str, order_id: str, status: str, expect: int = 200) -> Any:
        self.need(role)
        resp = self.api.post(f"/api/orders/{order_id}/status", self.tok[role], json_body={"status": status})
        return self.api.expect(resp, expect, f"{role} sets {status}")

    def get_order(self, role: str, order_id: str, expect: int = 200) -> Any:
        self.need(role)
        return self.api.expect(self.api.get(f"/api/orders/{order_id}", self.tok[role]), expect, f"{role} GET order")

    def expected_totals(self, order: dict) -> dict[str, int]:
        prices = {m["id"]: m["price_cents"] for m in self.menu}
        subtotal = sum(prices[i["menu_item_id"]] * i["quantity"] for i in order["items"])
        fee = self.restaurant["delivery_fee_cents"]
        tax = half_up(Decimal(subtotal + fee) * HST)
        return {"subtotal_cents": subtotal, "delivery_fee_cents": fee, "tax_cents": tax,
                "total_cents": subtotal + fee + tax}

    # ---------------------------------------------------------------- checks
    def s8_1(self) -> str:
        rows = self.compose.ps()
        by_service = {r.get("Service"): r for r in rows}
        ensure(set(by_service) == set(SERVICES), f"services are {sorted(by_service)}, expected {list(SERVICES)}")
        bad = {s: f"{r.get('State')}/{r.get('Health') or 'no-health'}" for s, r in by_service.items()
               if r.get("State") != "running" or r.get("Health") != "healthy"}
        ensure(not bad, f"not running (healthy): {bad}")
        return "frontend, backend, db: running (healthy)"

    def s8_2(self) -> str:
        resp = self.api.get("/")
        ensure(resp.status_code == 200, f"GET / returned {resp.status_code}")
        ensure("text/html" in resp.headers.get("Content-Type", ""), "GET / is not text/html")
        ensure("<html" in resp.text.lower() and "<script" in resp.text.lower(), "GET / is not the SPA index.html")
        deep = self.api.get("/orders/00000000-0000-0000-0000-000000000000")
        ensure(deep.status_code == 200 and "<html" in deep.text.lower(), f"deep link returned {deep.status_code}")
        missing = self.api.get("/api/this-route-does-not-exist")
        ensure(missing.status_code == 404, f"unknown /api/ path returned {missing.status_code}, expected 404 from backend")
        return "GET / and a deep link return index.html (200); unknown /api/ path is 404"

    def sec_hdr(self) -> str:
        h = self.api.get("/").headers
        want = {"X-Content-Type-Options": "nosniff", "X-Frame-Options": None, "Referrer-Policy": None}
        for name, value in want.items():
            ensure(name in h, f"missing header {name}")
            if value:
                ensure(h[name].lower() == value, f"{name} is {h[name]!r}")
        csp = h.get("Content-Security-Policy", "")
        for directive in ("default-src 'self'", "script-src 'self'", "style-src 'self'", "connect-src 'self'",
                          "frame-ancestors 'none'"):
            ensure(directive in csp, f"CSP lacks {directive!r}")
        ensure("unsafe-inline" not in csp and "unsafe-eval" not in csp, "CSP allows unsafe-inline/unsafe-eval")
        return "nosniff, X-Frame-Options, Referrer-Policy, strict CSP"

    def s8_3(self) -> str:
        resp = self.api.get("/api/health")
        body = self.api.expect(resp, 200, "GET /api/health")
        ensure(body == {"status": "ok", "db": "ok"}, f"body is {body}")
        return '{"status":"ok","db":"ok"}'

    def auth(self) -> str:
        accounts = {"customer": self.args.customer_email, "restaurant": self.args.restaurant_email,
                    "other_restaurant": self.args.other_restaurant_email, "courier": self.args.courier_email,
                    "admin": self.args.admin_email}
        problems = []
        for role, email in accounts.items():
            try:
                data = self.api.login(email, self.pw)
                me = self.api.expect(self.api.get("/api/auth/me", data["access_token"]), 200, f"/auth/me as {email}")
                want_role = "restaurant" if role == "other_restaurant" else role
                ensure(me.get("role") == want_role, f"{email} has role {me.get('role')!r}, expected {want_role!r}")
                self.tok[role], self.me[role] = data["access_token"], me
            except CheckFailed as exc:
                problems.append(str(exc))
        if "restaurant" in self.me and "other_restaurant" in self.me:
            if self.me["restaurant"].get("restaurant_id") == self.me["other_restaurant"].get("restaurant_id"):
                problems.append("--restaurant-email and --other-restaurant-email belong to the same restaurant")
        bad = self.api.post("/api/auth/login", json_body={"email": self.args.customer_email,
                                                           "password": "wrong-" + pysecrets.token_hex(8)})
        if bad.status_code != 401:
            problems.append(f"wrong password gave {bad.status_code}, expected 401")
        anon = self.api.get("/api/restaurants")
        if anon.status_code != 401:
            problems.append(f"GET /restaurants without a token gave {anon.status_code}, expected 401")
        if "customer" in self.tok:
            forged = self.api.get("/api/auth/me", self.tok["customer"][:-4] + "AAAA")
            if forged.status_code != 401:
                problems.append(f"tampered token gave {forged.status_code}, expected 401")
            admin_only = self.api.get("/api/admin/orders", self.tok["customer"])
            if admin_only.status_code != 403:
                problems.append(f"customer on /admin/orders gave {admin_only.status_code}, expected 403")
        ensure(not problems, "; ".join(problems))
        return "5 demo accounts log in with the right role; bad password, no token, tampered token: 401; wrong role: 403"

    def s8_4(self) -> str:
        order = self.place("persist")
        ensure(order.get("status") == "placed", f"new order status is {order.get('status')!r}")
        mine = self.api.expect(self.api.get("/api/orders/mine", self.tok["customer"]), 200, "GET /orders/mine")
        listed = find(mine, order["id"])
        ensure(listed is not None, "the new order is not in GET /orders/mine")
        ensure(listed.get("status") == "placed", f"My orders shows status {listed.get('status')!r}")
        return f"order {order['id']} listed with status placed"

    def totals(self) -> str:
        ensure(half_up(Decimal(2000 + 299) * HST) == 299, "self-test of the HST formula failed")
        order = self.orders.get("persist") or self.place("totals")
        want = self.expected_totals(order)
        got = {k: order.get(k) for k in want}
        ensure(got == want, f"order totals {got} != expected {want}")
        # Client-sent prices and totals must be ignored (or the request rejected)
        resp = self.api.post(
            "/api/orders", self.tok["customer"],
            json_body={"restaurant_id": self.restaurant["id"], "delivery_address": "1 Tamper Ln, Toronto, ON",
                       "items": [{"menu_item_id": self.menu[0]["id"], "quantity": 1, "price_cents": 1,
                                  "unit_price_cents": 1}],
                       "subtotal_cents": 1, "delivery_fee_cents": 0, "tax_cents": 0, "total_cents": 1},
            headers={"Idempotency-Key": f"smoke-{uuid.uuid4().hex}"})
        if resp.status_code in (400, 422):
            note = "tampered prices rejected"
        else:
            tampered = self.api.expect(resp, 201, "POST /orders with client prices")
            self.order_ids["tampered"] = str(tampered["id"])
            want_t = self.expected_totals(tampered)
            got_t = {k: tampered.get(k) for k in want_t}
            ensure(got_t == want_t, f"client-sent prices were used: {got_t} != {want_t}")
            ensure(tampered["items"][0].get("unit_price_cents") == self.menu[0]["price_cents"],
                   "order item unit_price_cents is not the menu price")
            note = "client-sent prices ignored"
        return (f"subtotal {want['subtotal_cents']} + fee {want['delivery_fee_cents']} + HST {want['tax_cents']}"
                f" = {want['total_cents']}; {note}")

    def idem(self) -> str:
        key = f"smoke-idem-{uuid.uuid4().hex}"
        first = self.place("idem", key=key)
        resp = self.api.post("/api/orders", self.tok["customer"], headers={"Idempotency-Key": key}, json_body={
            "restaurant_id": self.restaurant["id"], "delivery_address": "100 Queen St W, Toronto, ON",
            "items": [{"menu_item_id": self.menu[0]["id"], "quantity": 2},
                      {"menu_item_id": self.menu[1]["id"], "quantity": 1}], "note": "smoke test: idem"})
        ensure(resp.status_code in (200, 201), f"repeat POST returned {resp.status_code}")
        second = self.api.body(resp)
        ensure(str(second.get("id")) == str(first["id"]), f"repeat returned a different order id {second.get('id')}")
        mine = self.api.expect(self.api.get("/api/orders/mine", self.tok["customer"]), 200, "GET /orders/mine")
        count = sum(1 for o in as_list(mine) if str(o.get("id")) == str(first["id"]))
        ensure(count == 1, f"order appears {count} times in My orders")
        no_key = self.api.post("/api/orders", self.tok["customer"], json_body={
            "restaurant_id": self.restaurant["id"], "delivery_address": "x",
            "items": [{"menu_item_id": self.menu[0]["id"], "quantity": 1}]})
        ensure(no_key.status_code == 400, f"POST /orders without Idempotency-Key gave {no_key.status_code}, expected 400")
        # Cancel it so it does not clutter the courier and restaurant views
        self.api.post(f"/api/orders/{first['id']}/cancel", self.tok["customer"])
        return f"both calls returned {first['id']} (repeat HTTP {resp.status_code}); missing key gives 400"

    def life(self) -> str:
        self.need("customer", "restaurant", "courier", "admin")
        order = self.place("life")
        oid = str(order["id"])
        ensure(order.get("status") == "placed", f"new order status {order.get('status')!r}")
        avail = self.api.expect(self.api.get("/api/courier/available", self.tok["courier"]), 200, "courier available")
        ensure(oid not in ids_of(avail), "a placed order is already offered to couriers")

        self.set_status("restaurant", oid, "accepted")
        board = self.api.expect(self.api.get("/api/restaurant/orders", self.tok["restaurant"]), 200, "restaurant orders")
        ensure(oid in ids_of(board), "order is not on the restaurant's board")
        avail = self.api.expect(self.api.get("/api/courier/available", self.tok["courier"]), 200, "courier available")
        ensure(oid in ids_of(avail), "accepted, unassigned order is not offered to couriers")

        self.set_status("restaurant", oid, "preparing")
        self.set_status("restaurant", oid, "ready_for_pickup")
        claimed = self.api.expect(self.api.post(f"/api/orders/{oid}/claim", self.tok["courier"]), 200, "courier claim")
        courier = claimed.get("courier") if isinstance(claimed, dict) else None
        courier_id = courier.get("id") if isinstance(courier, dict) else (claimed or {}).get("courier_id")
        ensure(courier_id == self.me["courier"].get("id"), "claim did not assign the order to the courier")
        again = self.api.post(f"/api/orders/{oid}/claim", self.tok["courier"])
        ensure(again.status_code == 409, f"claiming a claimed order gave {again.status_code}, expected 409")
        avail = self.api.expect(self.api.get("/api/courier/available", self.tok["courier"]), 200, "courier available")
        ensure(oid not in ids_of(avail), "claimed order is still offered to couriers")
        mine = self.api.expect(self.api.get("/api/courier/orders", self.tok["courier"]), 200, "courier orders")
        ensure(oid in ids_of(mine), "claimed order is not in the courier's deliveries")

        self.set_status("courier", oid, "picked_up")
        self.set_status("courier", oid, "delivered")

        final = self.get_order("customer", oid)
        ensure(final.get("status") == "delivered", f"customer sees status {final.get('status')!r}")
        events = final.get("events")
        ensure(isinstance(events, list), "order has no 'events' history")
        history = [e.get("to_status") for e in events]
        ensure(history == LIFECYCLE, f"history is {history}, expected {LIFECYCLE}")
        ensure(all(e.get("created_at") for e in events), "a history entry has no timestamp")

        all_orders = self.api.expect(self.api.get("/api/admin/orders", self.tok["admin"]), 200, "admin orders")
        row = find(all_orders, oid)
        ensure(row is not None and row.get("status") == "delivered", "admin does not see the delivered order")
        self.get_order("admin", oid)
        users = self.api.expect(self.api.get("/api/admin/users", self.tok["admin"]), 200, "admin users")
        ensure("password_hash" not in json.dumps(users) and "$2b$" not in json.dumps(users),
               "/admin/users exposes password hashes")
        return f"order {oid}: " + " -> ".join(LIFECYCLE) + "; admin sees it; /admin/users has no hashes"

    def illegal(self) -> str:
        self.need("customer", "restaurant", "courier")
        spare = self.place("spare")
        oid = str(spare["id"])
        self.set_status("restaurant", oid, "delivered", expect=409)
        self.set_status("restaurant", oid, "ready_for_pickup", expect=409)
        claim = self.api.post(f"/api/orders/{oid}/claim", self.tok["courier"])
        ensure(claim.status_code == 409, f"courier claiming a placed order gave {claim.status_code}, expected 409")
        still = self.get_order("customer", oid)
        ensure(still.get("status") == "placed", f"rejected moves changed the status to {still.get('status')!r}")
        done = "placed->delivered, placed->ready_for_pickup, claim of placed"
        if "life" in self.order_ids:
            life = self.order_ids["life"]
            self.set_status("restaurant", life, "accepted", expect=409)
            self.set_status("courier", life, "picked_up", expect=409)
            done += ", delivered->accepted, delivered->picked_up"
        return f"409 for {done}"

    def forbidden_customer(self) -> str:
        oid = self.need_order("spare") if "spare" in self.order_ids else str(self.place("spare")["id"])
        other_pw = pysecrets.token_urlsafe(18)
        self.box.add("throwaway customer password", other_pw)
        email = f"smoke-{uuid.uuid4().hex[:12]}@hatch.test"
        reg = self.api.post("/api/auth/register",
                            json_body={"email": email, "password": other_pw, "display_name": "Smoke Test Customer"})
        ensure(reg.status_code in (200, 201), f"register second customer gave {reg.status_code}")
        token = (self.api.body(reg) or {}).get("access_token") or self.api.login(email, other_pw)["access_token"]
        self.box.add("throwaway customer token", token)
        me = self.api.expect(self.api.get("/api/auth/me", token), 200, "/auth/me as second customer")
        ensure(me.get("role") == "customer", f"self-registered account has role {me.get('role')!r}")
        read = self.api.get(f"/api/orders/{oid}", token)
        ensure(read.status_code == 403, f"second customer GET of the first customer's order gave {read.status_code}")
        cancel = self.api.post(f"/api/orders/{oid}/cancel", token)
        ensure(cancel.status_code == 403, f"second customer cancel gave {cancel.status_code}, expected 403")
        mine = self.api.expect(self.api.get("/api/orders/mine", token), 200, "second customer My orders")
        ensure(oid not in ids_of(mine), "first customer's order is in the second customer's My orders")
        return "GET 403, cancel 403, not in their My orders"

    def forbidden_restaurant(self) -> str:
        self.need("other_restaurant")
        oid = self.need_order("spare") if "spare" in self.order_ids else str(self.place("spare")["id"])
        self.set_status("other_restaurant", oid, "accepted", expect=403)
        self.set_status("other_restaurant", oid, "rejected", expect=403)
        read = self.api.get(f"/api/orders/{oid}", self.tok["other_restaurant"])
        ensure(read.status_code == 403, f"other restaurant GET gave {read.status_code}, expected 403")
        board = self.api.expect(self.api.get("/api/restaurant/orders", self.tok["other_restaurant"]), 200, "board")
        ensure(oid not in ids_of(board), "order is on the other restaurant's board")
        still = self.get_order("customer", oid)
        ensure(still.get("status") == "placed", f"status changed to {still.get('status')!r}")
        return "accept 403, reject 403, GET 403, not on their board"

    def cancel(self) -> str:
        oid = self.need_order("spare")
        done = self.api.expect(self.api.post(f"/api/orders/{oid}/cancel", self.tok["customer"]), 200, "cancel")
        ensure(done.get("status") == "cancelled", f"status after cancel is {done.get('status')!r}")
        again = self.api.post(f"/api/orders/{oid}/cancel", self.tok["customer"])
        ensure(again.status_code == 409, f"second cancel gave {again.status_code}, expected 409")
        if "tampered" in self.order_ids:
            self.api.post(f"/api/orders/{self.order_ids['tampered']}/cancel", self.tok["customer"])
        return "placed -> cancelled; repeat gives 409"

    def s8_6(self) -> str:
        time.sleep(1)  # let the last request lines flush
        backend = self.compose.logs("backend")
        frontend = self.compose.logs("frontend")

        parsed, non_json = [], []
        for line in backend:
            try:
                obj = json.loads(line)
                if isinstance(obj, dict):
                    parsed.append(obj)
                    continue
            except ValueError:
                pass
            non_json.append(line)
        ensure(not non_json, f"{len(non_json)} backend log line(s) are not JSON, first: {non_json[0][:120]!r}" if non_json else "")
        requests_seen = [o for o in parsed if "method" in o and "path" in o]
        ensure(requests_seen, "backend logged no request lines")
        for name in ("status", "user_id"):
            ensure(all(name in o for o in requests_seen), f"a backend request line has no '{name}' field")
        ensure(all(any(k.startswith("duration") for k in o) for o in requests_seen),
               "a backend request line has no duration field")
        seen = {(o.get("method"), o.get("path")) for o in requests_seen}
        wanted = [("GET", "/health"), ("POST", "/auth/login"), ("POST", "/orders"), ("GET", "/orders/mine")]
        missing = [f"{m} {p}" for m, p in wanted if (m, p) not in seen]
        ensure(not missing, f"backend has no JSON line for: {', '.join(missing)}")
        placed = [o for o in requests_seen if o.get("method") == "POST" and o.get("path") == "/orders"]
        ensure(any(o.get("user_id") for o in placed), "POST /orders lines carry no user_id")

        nginx = []
        for line in frontend:
            try:
                obj = json.loads(line)
            except ValueError:
                continue  # entrypoint and error-log lines are plain text
            if isinstance(obj, dict) and "status" in obj:
                nginx.append(obj)
        ensure(nginx, "Nginx wrote no JSON access-log lines")
        page = [o for o in nginx if o.get("method") == "GET" and (o.get("uri") or o.get("path")) in ("/", "/index.html")
                and str(o.get("status")) == "200"]
        ensure(page, "Nginx has no JSON line for GET / (step 2)")
        ensure(any(str(o.get("uri") or o.get("path") or "").startswith("/api/health") for o in nginx), "Nginx has no line for /api/health")

        everything = "\n".join(backend + frontend)
        leaks = [name for name, value in self.box.items() if value in everything]
        for marker, label in (("Bearer ", "a bearer token"), ("$2b$", "a bcrypt hash"),
                              ('"password":', "a password field"), ("eyJhbGci", "a JWT")):
            if marker in everything:
                leaks.append(label)
        ensure(not leaks, f"logs contain: {', '.join(leaks)}")
        return (f"backend {len(requests_seen)} JSON request lines (all {len(backend)} lines JSON), "
                f"Nginx {len(nginx)} JSON lines incl. GET /; no tokens/passwords/secrets")

    def net_5432(self) -> str:
        cfg = self.compose.config()
        services = cfg.get("services", {})
        ensure(set(services) == set(SERVICES), f"compose services are {sorted(services)}")
        published = {name: svc.get("ports") for name, svc in services.items() if svc.get("ports")}
        ensure(set(published) == {"frontend"}, f"services publishing ports: {sorted(published)}")
        for port in published["frontend"]:
            ensure(port.get("host_ip") == "127.0.0.1", f"frontend port bound to {port.get('host_ip') or '0.0.0.0'}")
            ensure(str(port.get("published")) == self.args.http_port and int(port.get("target")) == 8080,
                   f"frontend publishes {port.get('published')}->{port.get('target')}")
        for row in self.compose.ps():
            if row.get("Service") == "db":
                pubs = [p for p in row.get("Publishers") or [] if p.get("PublishedPort")]
                ensure(not pubs, f"db container publishes {pubs}")
        out = self.compose.run("port", "db", "5432")
        ensure(out.code != 0 or not out.out.strip() or out.out.strip().endswith(":0"),
               f"docker compose port db 5432 printed {out.out.strip()!r}")
        ensure(not port_open("127.0.0.1", 5432),
               "something accepts connections on 127.0.0.1:5432 (the db, or a PostgreSQL installed on the host)")
        return (f"only frontend publishes (127.0.0.1:{self.args.http_port}->8080); db has no published port; "
                "127.0.0.1:5432 refused")

    def priv_uid(self) -> str:
        uid = self.compose.must("exec", "-T", "backend", "id", "-u").strip()
        ensure(uid.isdigit(), f"id -u printed {uid!r}")
        ensure(uid != "0", "backend runs as root (uid 0)")
        return f"backend uid {uid}"

    def secrets_scan(self) -> str:
        box = self.box
        example = self.args.prototype_dir / ".env.example"
        if example.is_file() and re.search(r"public|demo-only", example.read_text(encoding="utf-8"), re.I):
            # DECISIONS #13: the demo password is intentionally public (shipped in the browser bundle for
            # one-click demo sign-in), so finding it in .env.example is expected. Logs are still checked for it.
            box = SecretBox()
            for name, value in self.box.items():
                if name != "DEMO_PASSWORD":
                    box.add(name, value)
        scanned, findings = scan_for_secrets(self.args.prototype_dir, box, self.args.scan_build_output)
        ensure(scanned > 0, "no files scanned")
        ensure(not findings, f"{len(findings)} finding(s): " + "; ".join(findings[:5]))
        what = "incl." if self.args.scan_build_output else "excl."
        return f"{scanned} text files clean ({what} node_modules/ and dist/)"

    def s8_5(self) -> str:
        oid = self.need_order("persist")
        before = self.get_order("customer", oid)
        ensure(before.get("status") == "placed", f"order is {before.get('status')!r} before the restart")
        print("    running docker compose down (data volume kept) ...", flush=True)
        self.compose.must("down", timeout=240)
        ensure(not any(r.get("State") == "running" for r in self.compose.ps()), "containers still running after down")
        print("    running docker compose up -d and waiting for healthy ...", flush=True)
        t0 = time.monotonic()
        self.compose.must("up", "-d", timeout=300)
        self.compose.wait_healthy(SERVICES, self.args.up_timeout)
        self.api.wait_health(60)
        healthy_after = time.monotonic() - t0
        self.tok["customer"] = self.api.login(self.args.customer_email, self.pw)["access_token"]
        mine = self.api.expect(self.api.get("/api/orders/mine", self.tok["customer"]), 200, "GET /orders/mine")
        ensure(find(mine, oid) is not None, "order from step 4 is gone after down / up -d")
        after = self.get_order("customer", oid)
        changed = sorted(k for k in set(before) | set(after) if before.get(k) != after.get(k))
        ensure(not changed, f"order changed across the restart: {changed}")
        return f"order {oid} unchanged after down / up -d (healthy again in {healthy_after:.0f}s)"


def main() -> int:
    args = parse_args()
    args.prototype_dir = args.prototype_dir.resolve()
    env_file = (args.env_file or args.prototype_dir / ".env").resolve()

    env_values = read_env_file(env_file) if env_file.is_file() else {}
    args.http_port = str(env_values.get("HATCH_HTTP_PORT") or "8080")
    if not args.base_url:
        args.base_url = f"http://localhost:{args.http_port}"

    box = SecretBox()
    demo_password = ""
    env_note = "missing"
    if env_file.is_file():
        demo_password = read_env_file(env_file).get("DEMO_PASSWORD", "")
        env_note = "DEMO_PASSWORD found" if demo_password else "no DEMO_PASSWORD"
    if demo_password and demo_password.lower() not in PLACEHOLDER_PASSWORDS:
        box.add("DEMO_PASSWORD", demo_password)
    for secret_file in sorted((args.prototype_dir / "secrets").glob("*.txt")):
        try:
            box.add(f"secrets/{secret_file.name}", secret_file.read_text(encoding="utf-8-sig").strip())
        except OSError:
            pass

    print("Hatch prototype tests (PRD Section 8)")
    print(f"  base URL      {args.base_url}")
    print(f"  prototype dir {args.prototype_dir}")
    print(f"  env file      {env_file} ({env_note})")
    print(f"  accounts      customer={args.customer_email} restaurant={args.restaurant_email} "
          f"other-restaurant={args.other_restaurant_email} courier={args.courier_email} admin={args.admin_email}")
    print(f"  secrets known {len(box.items())} (values never printed)")
    if args.dry_run:
        print("\nChecks (in run order):")
        for key, title, needs_docker in CHECKS:
            skipped = (key == "S8-5" and args.skip_persistence) or (needs_docker and args.skip_docker)
            print(f"  {key:<9} {title}{'  [skipped]' if skipped else ''}")
        return 0
    if not demo_password:
        print(f"\nSetup error: DEMO_PASSWORD not found in {env_file}. Copy .env.example to .env and set it.")
        return 2
    if not (args.prototype_dir / "compose.yaml").is_file() and not args.skip_docker:
        print(f"\nSetup error: no compose.yaml in {args.prototype_dir}.")
        return 2

    suite = Suite(args, demo_password, box)
    runner = Runner(redact=box.redact, verbose=args.verbose)
    funcs = {
        "S8-1": suite.s8_1, "S8-2": suite.s8_2, "SEC-HDR": suite.sec_hdr, "S8-3": suite.s8_3, "AUTH": suite.auth,
        "S8-4": suite.s8_4, "TOTALS": suite.totals, "IDEM": suite.idem, "LIFE": suite.life, "409": suite.illegal,
        "403-CUST": suite.forbidden_customer, "403-REST": suite.forbidden_restaurant, "CANCEL": suite.cancel,
        "S8-6": suite.s8_6, "NET-5432": suite.net_5432, "PRIV-UID": suite.priv_uid, "SECRETS": suite.secrets_scan,
        "S8-5": suite.s8_5,
    }

    print("\nWaiting for /api/health ...", flush=True)
    try:
        suite.api.wait_health(30)
    except CheckFailed as exc:
        print(f"  warning: {exc}; running the checks anyway")

    print("\nRunning checks:")
    for key, title, needs_docker in CHECKS:
        if needs_docker and args.skip_docker:
            runner.skip(key, title, "--skip-docker")
        elif key == "S8-5" and args.skip_persistence:
            runner.skip(key, title, "--skip-persistence")
        else:
            runner.run(key, title, funcs[key])

    print("\n" + runner.table() + "\n")
    passed = sum(1 for r in runner.results if r.status == "PASS")
    print(f"{passed} passed, {len(runner.failed)} failed, {len(runner.skipped)} skipped")
    if runner.failed:
        print("FAILED: " + ", ".join(r.key for r in runner.failed))
        return 1
    print("ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
