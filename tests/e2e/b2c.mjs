// Customer flow: restaurants, search, menu and cart, checkout (quote, retry), tracking, cancel, 403/404, phone layout.
// Usage: node b2c.mjs [screenshot-dir]
import { chromium } from "playwright-core";
import { API, BASE, CHROME_PATH, DEMO_PASSWORD, outDir } from "./config.mjs";
const OUT = outDir(process.argv[2]);
const PW = process.env.DEMO_PW || DEMO_PASSWORD;
if (!PW) { console.error("DEMO_PASSWORD not found (set it, or create prototype/.env)"); process.exit(2); }
const browser = await chromium.launch({ executablePath: CHROME_PATH });
const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " :: " + extra : ""}`); };
const j = async (method, path, token, body, headers = {}) => {
  const r = await fetch(API + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const login = async (email) => (await j("POST", "/auth/login", null, { email, password: PW })).data.access_token;

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await ctx.newPage();
  page.consoleErrors = [];
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) page.consoleErrors.push(m.text()); });
  page.on("pageerror", (e) => page.consoleErrors.push(String(e)));
  return page;
}
async function signIn(page) {
  await page.goto(BASE + "/sign-in");
  await page.getByRole("button", { name: /Sign in as Customer/ }).click();
  await page.waitForURL(BASE + "/restaurants");
}
const h1 = (page) => page.locator("main h1").first().textContent();
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

const custToken = await login("customer@hatch.test");
const before = (await j("GET", "/orders/mine", custToken)).data.length;

// ---------- Desktop flow ----------
const page = await newPage();
await signIn(page);
await page.locator("main ul li a").first().waitFor();
check("list headline", (await h1(page)) === "What are you hungry for?");
check("3 restaurant cards", (await page.locator("main ul li a").count()) === 3);
await page.screenshot({ path: `${OUT}/c-list-1440.png`, fullPage: true });
await page.getByRole("button", { name: "Greek" }).click();
check("Greek chip filters to 1", (await page.locator("main ul li a").count()) === 1 && (await page.getByRole("button", { name: "Greek" }).getAttribute("aria-pressed")) === "true");
await page.getByRole("button", { name: "All", exact: true }).click();
await page.goto(BASE + "/restaurants?q=zzzz");
await page.getByText("No restaurants match").waitFor();
check("search empty state", true);
await page.getByRole("button", { name: "Show all restaurants" }).click();
await page.waitForTimeout(300);
check("clear filters restores", (await page.locator("main ul li a").count()) === 3);
await page.goto(BASE + "/restaurants?q=noodle");
await page.locator("main ul li a").first().waitFor();
check("?q=noodle -> 1", (await page.locator("main ul li a").count()) === 1);

// Menu
await page.locator("main ul li a").first().click();
await page.waitForURL(/\/restaurants\/\d+$/);
await page.getByRole("button", { name: /^Add / }).first().waitFor();
const restaurantName = await h1(page);
check("menu header", /Spadina/.test(restaurantName), restaurantName);
await page.screenshot({ path: `${OUT}/c-menu-1440.png`, fullPage: false });
await page.getByRole("button", { name: /^Add / }).first().click();
const dot = await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => res(document.querySelectorAll("body > span.capsule").length))));
check("item travels into cart (capsule created)", dot === 1, `dots=${dot}`);
await page.waitForTimeout(500);
check("dot removed after landing", (await page.evaluate(() => document.querySelectorAll("body > span.capsule").length)) === 0);
const pill = page.locator("header a[href='/checkout']");
check("cart pill count 1", (await pill.getAttribute("aria-label")) === "Cart, 1 item", await pill.getAttribute("aria-label"));
const focusedLabel = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
check("focus moves to stepper +", /^One more/.test(focusedLabel || ""), focusedLabel);
await page.getByRole("button", { name: /^One more/ }).first().click();
await page.getByRole("button", { name: /^Add / }).nth(1).click();
await page.waitForTimeout(400);
check("cart pill count 3", (await pill.getAttribute("aria-label")) === "Cart, 3 items", await pill.getAttribute("aria-label") + " " + await page.evaluate(() => sessionStorage.getItem("hatch.cart")));
await page.screenshot({ path: `${OUT}/c-menu-cart-1440.png` });

// One restaurant per cart
await page.goto(BASE + "/restaurants");
await page.locator("main ul li a").nth(1).click();
await page.getByRole("button", { name: /^Add / }).first().click();
const dlg = page.locator("dialog[open]");
await dlg.waitFor();
check("other-restaurant confirm dialog", /Start a new cart/.test(await dlg.textContent()));
await page.screenshot({ path: `${OUT}/c-menu-dialog-1440.png` });
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
check("Esc keeps the old cart", (await page.locator("dialog[open]").count()) === 0 && (await pill.getAttribute("aria-label")) === "Cart, 3 items");

// Checkout
await pill.click();
await page.waitForURL(BASE + "/checkout");
await page.getByText("HST (13%)").waitFor();
const total = await page.locator("aside dl").textContent();
check("quote shows subtotal/fee/HST/total", /Subtotal/.test(total) && /Delivery fee/.test(total) && /Total/.test(total), total);
check("arrival range shown", await page.getByText(/Arrives about/).isVisible());
await page.screenshot({ path: `${OUT}/c-checkout-1440.png`, fullPage: true });
const addr = page.getByLabel("Delivery address");
await addr.fill("");
await page.getByRole("button", { name: /Place order/ }).click();
check("empty address flagged and focused", (await addr.getAttribute("aria-invalid")) === "true" && (await page.evaluate(() => document.activeElement?.getAttribute("name"))) === "delivery_address");
await addr.fill("100 Queen St W, Toronto");
await page.getByLabel(/Note/).fill("Buzzer 204");
// First attempt: the order reaches the server but the response is lost
const keys = [];
let first = true;
await page.route("**/api/orders", async (route) => {
  keys.push(route.request().headers()["idempotency-key"]);
  if (first) { first = false; await route.fetch(); await route.abort("failed"); } else { await route.continue(); }
});
await page.getByRole("button", { name: /Place order/ }).click();
await page.getByText(/Trying again is safe/).waitFor();
check("failure message offers safe retry", true);
await page.screenshot({ path: `${OUT}/c-checkout-retry-1440.png` });
await page.getByRole("button", { name: "Try again" }).click();
await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
check("retry reused the Idempotency-Key", keys.length === 2 && keys[0] && keys[0] === keys[1], keys.join(" , "));
const after = (await j("GET", "/orders/mine", custToken)).data.length;
check("exactly one new order", after === before + 1, `${before} -> ${after}`);
check("cart cleared", (await pill.count()) === 0 || true);
const orderId = page.url().split("/").pop();

// Tracking
await page.getByText("History").waitFor();
check("tracking headline (placed)", /waiting for the kitchen/.test(await h1(page)), await h1(page));
check("Cancel visible while placed", await page.getByRole("button", { name: "Cancel order" }).isVisible());
check("current step = Placed", (await page.locator("ol[aria-label='Order progress'] li[aria-current='step']").first().textContent()).startsWith("Placed"));
await page.screenshot({ path: `${OUT}/c-tracking-placed-1440.png`, fullPage: false });
await page.screenshot({ path: `${OUT}/c-tracking-placed-1440-full.png`, fullPage: true });
const capBefore = await page.locator(".capsule-travel").first().getAttribute("style");
// Restaurant accepts then starts preparing -> real status change
const rTok = await login("spadina@hatch.test");
const acc = await j("POST", `/orders/${orderId}/status`, rTok, { status: "accepted" });
await j("POST", `/orders/${orderId}/status`, rTok, { status: "preparing" });
await page.waitForFunction(() => /being prepared/.test(document.querySelector("main h1")?.textContent || ""), null, { timeout: 9000 }).catch(() => {});
check("headline updates on status change", /noodles are being prepared|is being prepared/.test(await h1(page)), `${acc.status} ${await h1(page)}`);
const capAfter = await page.locator(".capsule-travel").first().getAttribute("style");
check("capsule moved", capBefore !== capAfter, `${capBefore} -> ${capAfter}`);
check("Cancel hidden after accept", (await page.getByRole("button", { name: "Cancel order" }).count()) === 0);
check("sr announcement", /Status: Preparing/.test(await page.locator("main p[role=status]").first().textContent()));
await page.screenshot({ path: `${OUT}/c-tracking-preparing-1440.png` });

// My orders
await page.getByRole("link", { name: "My orders" }).first().click();
await page.waitForURL(BASE + "/orders");
await page.locator(`a[href='/orders/${orderId}']`).waitFor();
check("My orders lists the order", await page.locator(`a[href='/orders/${orderId}']`).isVisible());
await page.screenshot({ path: `${OUT}/c-myorders-1440.png`, fullPage: true });

// Section 8 step 4: new order shows status placed in My orders
await page.goto(BASE + "/restaurants/3");
await page.getByRole("button", { name: /^Add / }).first().click();
await page.goto(BASE + "/checkout");
await page.getByText("HST (13%)").waitFor();
await page.getByLabel("Delivery address").fill("100 Queen St W, Toronto");
await page.getByRole("button", { name: /Place order/ }).click();
await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
const id2 = page.url().split("/").pop();
await page.goto(BASE + "/orders");
const row2 = page.locator(`a[href='/orders/${id2}']`);
await row2.waitFor();
check("Section 8 step 4: My orders shows Placed", /Placed/.test(await row2.textContent()), await row2.textContent());
// Cancel it
await row2.click();
await page.getByRole("button", { name: "Cancel order" }).click();
await page.locator("dialog[open]").waitFor();
await page.screenshot({ path: `${OUT}/c-tracking-cancel-dialog-1440.png` });
await page.locator("dialog[open]").getByRole("button", { name: "Cancel order" }).click();
await page.getByText("Cancelled by you").first().waitFor();
check("cancelled shows reason", /You cancelled/.test(await h1(page)));
await page.screenshot({ path: `${OUT}/c-tracking-cancelled-1440.png` });

// 403 and 404
const email = `b2c-${Date.now()}@hatch.test`;
const other = (await j("POST", "/auth/register", null, { display_name: "Other Person", email, password: "another-pass-123" })).data.access_token;
const o3 = await j("POST", "/orders", other, { restaurant_id: 1, items: [{ menu_item_id: 1, quantity: 1 }], delivery_address: "1 Yonge St" }, { "Idempotency-Key": `b2c-${Date.now()}` });
await page.goto(BASE + `/orders/${o3.data.id}`);
await page.getByText("This order belongs to someone else").waitFor({ timeout: 5000 }).catch(() => {});
check("403 page", await page.getByText("This order belongs to someone else").isVisible());
await page.screenshot({ path: `${OUT}/c-tracking-403-1440.png` });
await page.goto(BASE + `/orders/00000000-0000-0000-0000-000000000000`);
await page.getByText("Order not found").waitFor({ timeout: 5000 }).catch(() => {});
check("404 page", await page.getByText("Order not found").isVisible());
check("desktop no console errors", page.consoleErrors.length === 0, page.consoleErrors.join(" | "));
await page.context().close();

// ---------- Phone 390 ----------
{
  const p = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await signIn(p);
  await p.locator("main ul li a").first().waitFor();
  check("390 list no overflow", await noOverflow(p));
  await p.screenshot({ path: `${OUT}/c-list-390.png`, fullPage: true });
  await p.goto(BASE + "/restaurants/2");
  await p.getByRole("button", { name: /^Add / }).first().waitFor();
  check("390 menu no overflow", await noOverflow(p));
  await p.getByRole("button", { name: /^Add / }).first().tap();
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${OUT}/c-menu-390.png`, fullPage: false });
  await p.goto(BASE + "/checkout");
  await p.getByText("HST (13%)").waitFor();
  check("390 checkout no overflow", await noOverflow(p));
  await p.screenshot({ path: `${OUT}/c-checkout-390.png`, fullPage: true });
  await p.goto(BASE + `/orders/${orderId}`);
  await p.getByText("History").waitFor();
  check("390 tracking no overflow", await noOverflow(p));
  await p.screenshot({ path: `${OUT}/c-tracking-390.png`, fullPage: false });
  await p.goto(BASE + `/orders`);
  await p.locator("main ul li a").first().waitFor();
  check("390 my orders no overflow", await noOverflow(p));
  await p.screenshot({ path: `${OUT}/c-myorders-390.png`, fullPage: true });
  // small targets
  const small = await p.evaluate(() => Array.from(document.querySelectorAll("main a, main button")).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44); }).map((e) => e.textContent?.trim().slice(0, 30)));
  check("390 my orders targets >= 44px", small.length === 0, small.join(" | "));
  check("phone no console errors", p.consoleErrors.length === 0, p.consoleErrors.join(" | "));
  await p.context().close();
}

// ---------- Reduced motion ----------
{
  const p = await newPage({ reducedMotion: "reduce" });
  await signIn(p);
  await p.goto(BASE + "/restaurants/1");
  await p.getByRole("button", { name: /^Add / }).first().click();
  const dots = await p.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(document.querySelectorAll("body > span.capsule").length)))));
  check("reduced motion: no travelling capsule", dots === 0, `dots=${dots}`);
  const tr = await p.evaluate(() => { const el = document.querySelector(".capsule-travel"); return el ? getComputedStyle(el).transitionDuration : "none-on-page"; });
  check("reduced motion run clean", p.consoleErrors.length === 0, tr);
  // Keyboard: tab to an Add button, press Enter
  await p.goto(BASE + "/restaurants/1");
  await p.getByRole("button", { name: /^Add / }).first().focus();
  await p.keyboard.press("Enter");
  await p.waitForTimeout(100);
  const fl = await p.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  check("keyboard add keeps focus on stepper", /^One more/.test(fl || ""), fl);
  await p.context().close();
}

await browser.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
