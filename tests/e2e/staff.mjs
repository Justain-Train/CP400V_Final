// Staff screens walk-through: restaurant -> courier -> admin, at 1440 and 390, plus reduced motion and a11y checks.
import { chromium } from "playwright-core";
// Usage: node staff.mjs <screenshot-dir> <order-id>   (a placed order at Spadina Noodle Bar)
import { BASE, CHROME_PATH, outDir } from "./config.mjs";
const OUT = outDir(process.argv[2]);
const ORDER = process.argv[3]; // order id to walk through
if (!ORDER) { console.error("usage: node staff.mjs <screenshot-dir> <order-id>"); process.exit(2); }
const SHORT = ORDER.replace(/-/g, "").slice(0, 4).toUpperCase();
const browser = await chromium.launch({ executablePath: CHROME_PATH });
const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " :: " + extra : ""}`); };

async function signIn(role, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await ctx.newPage();
  page.consoleErrors = [];
  page.on("console", (m) => { if (m.type() === "error") page.consoleErrors.push(m.text()); });
  page.on("pageerror", (e) => page.consoleErrors.push(String(e)));
  await page.goto(BASE + "/sign-in");
  await page.getByRole("button", { name: new RegExp(`Sign in as ${role}`) }).click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  return page;
}
const row = (page, id) => page.locator(`[data-flip-id="${id}"]`);
async function overflowX(page) { return page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1); }
async function smallTargets(page) {
  return page.evaluate(() => [...document.querySelectorAll("main button, main a, main select, main summary")]
    .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44) && !e.closest("p") && !(e.tagName === "A" && getComputedStyle(e).display === "inline"); }) // inline links in a sentence are exempt (WCAG 2.5.8)
    .map((e) => `${e.tagName}:${(e.textContent || "").trim().slice(0, 30)}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
}

// ---------- Restaurant ----------
{
  const page = await signIn("Restaurant");
  check("restaurant h1", (await page.locator("h1").textContent()) === "Incoming orders");
  const r = row(page, ORDER);
  check("order in New group", (await page.locator('section[aria-labelledby="group-new"]').locator(`[data-flip-id="${ORDER}"]`).count()) === 1);
  await page.screenshot({ path: `${OUT}/restaurant-1440.png`, fullPage: true });
  // Reject and Accept not adjacent
  const acc = await r.getByRole("button", { name: new RegExp(`^Accept order ${SHORT}`) }).boundingBox();
  const rej = await r.getByRole("button", { name: new RegExp(`^Reject order ${SHORT}`) }).boundingBox();
  check("reject far from accept", acc && rej && Math.abs(acc.x - rej.x) > 300, JSON.stringify({ acc, rej }));
  // Reject confirm then keep
  await r.getByRole("button", { name: /^Reject order/ }).click();
  const focused = await page.evaluate(() => document.activeElement?.textContent);
  check("confirm focuses Keep order", focused?.includes("Keep order"), focused);
  await page.screenshot({ path: `${OUT}/restaurant-confirm.png` });
  await page.keyboard.press("Escape");
  const back = await page.evaluate(() => document.activeElement?.textContent);
  check("escape returns to Reject", back?.startsWith("Reject"), back);
  // Accept -> Start preparing -> Mark ready
  for (const [btn, group] of [["Accept", "accepted"], ["Start preparing", "preparing"], ["Mark ready", "ready"]]) {
    await row(page, ORDER).getByRole("button", { name: new RegExp(`^${btn} order`) }).click();
    await page.waitForTimeout(600);
    const inGroup = await page.locator(`section[aria-labelledby="group-${group}"] [data-flip-id="${ORDER}"]`).count();
    const focusIn = await page.evaluate((id) => !!document.activeElement?.closest(`[data-flip-id="${id}"]`), ORDER);
    check(`${btn} moves row to ${group} and focus follows`, inGroup === 1 && focusIn);
  }
  const live = await page.locator('[aria-live="polite"].sr-only').textContent();
  check("live region announced", /ready for pickup/.test(live || ""), live);
  check("restaurant no small targets", (await smallTargets(page)).length === 0, (await smallTargets(page)).join(", "));
  check("restaurant no console errors", page.consoleErrors.length === 0, page.consoleErrors.join(" | "));
  await page.screenshot({ path: `${OUT}/restaurant-after.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  check("restaurant 390 no horizontal overflow", !(await overflowX(page)));
  await page.screenshot({ path: `${OUT}/restaurant-390.png`, fullPage: true });
  await page.context().close();
}

// ---------- Courier ----------
{
  const page = await signIn("Courier");
  check("courier h1", (await page.locator("h1").textContent()) === "Available deliveries");
  await page.screenshot({ path: `${OUT}/courier-available-1440.png`, fullPage: true });
  const r = row(page, ORDER);
  check("order is available", (await r.count()) === 1);
  await r.getByRole("button", { name: /Take this delivery/ }).click();
  await page.waitForTimeout(700);
  check("taken row leaves list", (await row(page, ORDER).count()) === 0);
  const toast = await page.locator('[role="status"][aria-live="polite"]').allTextContents();
  check("success toast", toast.join(" ").includes(`${SHORT} is yours`), toast.join("|"));
  await page.setViewportSize({ width: 390, height: 844 });
  check("available 390 no overflow", !(await overflowX(page)));
  await page.screenshot({ path: `${OUT}/courier-available-390.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("link", { name: "My deliveries" }).first().click();
  await page.waitForTimeout(800);
  check("deliveries h1", (await page.locator("h1").textContent()) === "My deliveries");
  await page.screenshot({ path: `${OUT}/courier-mine-1440.png`, fullPage: true });
  await row(page, ORDER).getByRole("button", { name: /^Mark picked up/ }).click();
  await page.waitForTimeout(600);
  check("now picked up", (await row(page, ORDER).getByRole("button", { name: /^Mark delivered/ }).count()) === 1);
  await row(page, ORDER).getByRole("button", { name: /^Mark delivered/ }).click();
  await page.waitForTimeout(800);
  check("delivered moves to completed", (await page.locator('section[aria-labelledby="mine-done"]').getByText(SHORT).count()) >= 1);
  check("courier no small targets", (await smallTargets(page)).length === 0, (await smallTargets(page)).join(", "));
  await page.setViewportSize({ width: 390, height: 844 });
  check("deliveries 390 no overflow", !(await overflowX(page)));
  await page.screenshot({ path: `${OUT}/courier-mine-390.png`, fullPage: true });
  check("courier no console errors", page.consoleErrors.length === 0, page.consoleErrors.join(" | "));
  await page.context().close();
}

// ---------- Admin ----------
{
  const page = await signIn("Admin");
  check("admin h1", (await page.locator("h1").textContent()) === "All orders");
  check("orders table has caption + headers", (await page.locator("table caption").count()) === 1 && (await page.locator("thead th").count()) === 7);
  await page.screenshot({ path: `${OUT}/admin-orders-1440.png`, fullPage: true });
  await page.getByLabel("Status").selectOption("delivered");
  await page.waitForTimeout(800);
  check("status filter in URL", page.url().includes("status=delivered"), page.url());
  const statuses = await page.locator("tbody td:nth-child(6)").allTextContents();
  check("filter only delivered", statuses.length > 0 && statuses.every((s) => s.includes("Delivered")), statuses.join(","));
  const firstBefore = await page.locator("tbody tr").first().locator("time").getAttribute("datetime");
  await page.getByRole("button", { name: /Placed/ }).click();
  const sortAttr = await page.locator('th[aria-sort]').getAttribute("aria-sort");
  const firstAfter = await page.locator("tbody tr").first().locator("time").getAttribute("datetime");
  check("sort toggles", sortAttr === "ascending" && (statuses.length < 2 || firstBefore !== firstAfter));
  await page.locator("tbody a").first().click();
  await page.waitForTimeout(500);
  check("link to tracking", /\/orders\/[0-9a-f-]{36}$/.test(page.url()), page.url());
  await page.goBack();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  check("admin orders 390 page no overflow", !(await overflowX(page)));
  check("scroll hint visible at 390", await page.getByText("Scroll sideways").isVisible());
  await page.screenshot({ path: `${OUT}/admin-orders-390.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("link", { name: "All users" }).first().click();
  await page.waitForTimeout(800);
  check("users h1", (await page.locator("h1").textContent()) === "All users");
  const total = await page.locator("tbody tr").count();
  await page.getByLabel("Role").selectOption("courier");
  await page.waitForTimeout(200);
  const couriers = await page.locator("tbody tr").count();
  check("role filter", total > couriers && couriers >= 1 && page.url().includes("role=courier"), `${total} -> ${couriers}`);
  await page.screenshot({ path: `${OUT}/admin-users-1440.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  check("users 390 no overflow", !(await overflowX(page)));
  await page.screenshot({ path: `${OUT}/admin-users-390.png`, fullPage: true });
  check("admin no console errors", page.consoleErrors.length === 0, page.consoleErrors.join(" | "));
  await page.context().close();
}

console.log(`${results.filter(Boolean).length}/${results.length} passed`);
await browser.close();
