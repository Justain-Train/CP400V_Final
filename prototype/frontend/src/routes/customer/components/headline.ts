// The tracking headline in plain words, from the status and what was ordered ("Your noodles are being
// prepared."). The food word comes from the dish names; with no recognisable word it falls back to "order".
import type { Order, Role } from "../../../lib/api";
import { shortOrderId } from "../../../lib/format";

interface Food {
  word: string;
  plural: boolean;
}

// Checked against dish names, most specific first. Plural words take "are"/"them".
const FOODS: { match: RegExp; food: Food }[] = [
  { match: /noodle/i, food: { word: "noodles", plural: true } },
  { match: /dumpling/i, food: { word: "dumplings", plural: true } },
  { match: /taco/i, food: { word: "tacos", plural: true } },
  { match: /souvlaki/i, food: { word: "souvlaki", plural: false } },
  { match: /gyro/i, food: { word: "gyro", plural: false } },
  { match: /pizza/i, food: { word: "pizza", plural: false } },
  { match: /burger/i, food: { word: "burgers", plural: true } },
  { match: /sushi/i, food: { word: "sushi", plural: false } },
  { match: /curry/i, food: { word: "curry", plural: false } },
];
const ORDER: Food = { word: "order", plural: false };

/** The main dish word: the priciest line whose name we recognise */
export function foodOf(order: Pick<Order, "items">): Food {
  const lines = [...order.items].sort((a, b) => b.line_total_cents - a.line_total_cents);
  for (const l of lines) {
    const hit = FOODS.find((f) => f.match.test(l.name));
    if (hit) return hit.food;
  }
  return ORDER;
}

export function firstName(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? displayName;
}

export function trackingHeadline(order: Order, viewerRole: Role, viewerId: number): string {
  const mine = viewerRole === "customer" && order.customer.id === viewerId;
  if (!mine) return staffHeadline(order);

  const f = foodOf(order);
  const your = `Your ${f.word}`;
  const be = f.plural ? "are" : "is";
  const them = f.plural ? "them" : "it";
  const courier = order.courier ? firstName(order.courier.display_name) : null;
  switch (order.status) {
    case "placed":
      return `Your order is waiting for the kitchen.`;
    case "accepted":
      return `The kitchen accepted your order.`;
    case "preparing":
      return `${your} ${be} being prepared.`;
    case "ready_for_pickup":
      return courier ? `${your} ${be} ready. ${courier} is coming to pick ${them} up.` : `${your} ${be} ready for a courier.`;
    case "picked_up":
      return courier ? `${courier} is on the way with your ${f.word}.` : `${your} ${be} on the way.`;
    case "delivered":
      return `${your} ${f.plural ? "were" : "was"} delivered. Enjoy.`;
    case "rejected":
      return `The restaurant couldn't take this order.`;
    case "cancelled":
      return `You cancelled this order.`;
  }
}

function staffHeadline(order: Order): string {
  const ref = `Order ${shortOrderId(order.id)}`;
  switch (order.status) {
    case "placed":
      return `${ref} is waiting to be accepted.`;
    case "accepted":
      return `${ref} was accepted.`;
    case "preparing":
      return `${ref} is being prepared.`;
    case "ready_for_pickup":
      return `${ref} is ready for pickup.`;
    case "picked_up":
      return `${ref} is on the way.`;
    case "delivered":
      return `${ref} was delivered.`;
    case "rejected":
      return `${ref} was rejected.`;
    case "cancelled":
      return `${ref} was cancelled.`;
  }
}
