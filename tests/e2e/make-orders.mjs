// Creates the test orders that staff.mjs and staff2.mjs need, through the normal API (no backdoor).
// Prints the ids as shell-friendly lines. Usage: node make-orders.mjs
//   PLACED=<id>    a placed order at Spadina Noodle Bar (for staff.mjs, and staff2.mjs first argument)
//   ACCEPTED=<id>  a second order, accepted by the restaurant (staff2.mjs second argument)
import { randomUUID } from "node:crypto";
import { API, DEMO_PASSWORD } from "./config.mjs";

if (!DEMO_PASSWORD) { console.error("DEMO_PASSWORD not found (set it, or create prototype/.env)"); process.exit(2); }

async function call(method, path, token, body, headers = {}) {
  const r = await fetch(API + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(data)}`);
  return data;
}
const login = async (email) => (await call("POST", "/auth/login", null, { email, password: DEMO_PASSWORD })).access_token;

const customer = await login("customer@hatch.test");
const restaurant = await login("spadina@hatch.test");
const spadina = (await call("GET", "/restaurants", customer)).find((r) => r.name === "Spadina Noodle Bar");
if (!spadina) throw new Error("Spadina Noodle Bar not found in /restaurants");
const { items } = await call("GET", `/restaurants/${spadina.id}/menu`, customer);

const place = () =>
  call("POST", "/orders", customer, {
    restaurant_id: spadina.id,
    items: [{ menu_item_id: items[0].id, quantity: 1 }],
    delivery_address: "100 Queen St W, Toronto",
    note: "e2e test order",
  }, { "Idempotency-Key": randomUUID() });

const placed = await place();
const accepted = await place();
await call("POST", `/orders/${accepted.id}/status`, restaurant, { status: "accepted" });

console.log(`PLACED=${placed.id}`);
console.log(`ACCEPTED=${accepted.id}`);
