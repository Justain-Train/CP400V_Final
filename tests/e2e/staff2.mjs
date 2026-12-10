// Motion (FLIP runs / reduced motion instant), 409 on claim, CLS on load, keyboard reachability.
import { chromium } from "playwright-core";
// Usage: node staff2.mjs <placed-order-id> <accepted-order-id> [demo-password]   (screenshots go to OUT or tests/e2e/out)
import { API, BASE, CHROME_PATH, DEMO_PASSWORD, outDir } from "./config.mjs";
const [A, B2, PW_ARG] = process.argv.slice(2); // A: placed order, B2: accepted order
const PW = PW_ARG || DEMO_PASSWORD;
const OUT = outDir();
if (!A || !B2 || !PW) { console.error("usage: node staff2.mjs <placed-order-id> <accepted-order-id> [demo-password]"); process.exit(2); }
const browser = await chromium.launch({ executablePath: CHROME_PATH });
const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " :: " + extra : ""}`); };

async function signIn(role, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await ctx.newPage();
  page.errs = [];
  page.on("pageerror", (e) => page.errs.push(String(e)));
  // The 409 below is caused on purpose; the browser logs every non-2xx response as a console error
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource: .*409/.test(m.text())) page.errs.push(m.text()); });
  await page.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(BASE + "/sign-in");
  await page.getByRole("button", { name: new RegExp(`Sign in as ${role}`) }).click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
  return page;
}
const sel = (id) => `[data-flip-id="${id}"]`;

// Restaurant, normal motion: Accept starts a FLIP animation
{
  const page = await signIn("Restaurant");
  check("restaurant CLS < 0.1 on load", (await page.evaluate(() => window.__cls)) < 0.1, String(await page.evaluate(() => window.__cls)));
  await page.locator(sel(A)).getByRole("button", { name: /^Accept order/ }).click();
  await page.waitForFunction((s) => document.querySelector(s)?.closest("section")?.getAttribute("aria-labelledby") === "group-accepted", sel(A));
  const anims = await page.evaluate((s) => document.querySelector(s).getAnimations().filter((a) => a.id === "flip").length, sel(A));
  check("row move animates (FLIP)", anims === 1, String(anims));
  // Keyboard: Tab (from the headline, however busy the board is) reaches this order's next-step button, and a
  // Reject button when any placed order is on the board. Walks the whole tab order once instead of a fixed budget.
  await page.locator("h1").focus();
  const wantReject = (await page.getByRole("button", { name: /^Reject/ }).count()) > 0;
  let rowAction = "", reject = false, steps = 0, first = null;
  while (steps < 500) {
    await page.keyboard.press("Tab");
    steps++;
    const f = await page.evaluate((s) => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      if (!el.dataset.kbProbe) el.dataset.kbProbe = String(Math.random());
      return { id: el.dataset.kbProbe, text: el.textContent?.trim() ?? "", inRow: !!el.closest(s) };
    }, sel(A));
    if (!f) continue;
    if (first === null) first = f.id;
    else if (f.id === first) break; // wrapped around the page
    if (f.inRow && /^(Start preparing|Accept)/.test(f.text)) rowAction = f.text;
    if (f.text.startsWith("Reject")) reject = true;
    if (rowAction && (reject || !wantReject)) break;
  }
  check("keyboard reaches row actions", Boolean(rowAction) && (reject || !wantReject), `row="${rowAction}" reject=${reject}/${wantReject} tabs=${steps}`);
  // Focus ring visible on a button
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  check("focus ring visible", outline !== "none", outline);
  check("no errors", page.errs.length === 0, page.errs.join(" | "));
  await page.context().close();
}

// Restaurant, reduced motion: no FLIP
{
  const page = await signIn("Restaurant", { reducedMotion: "reduce" });
  await page.locator(sel(A)).getByRole("button", { name: /^Start preparing order/ }).click();
  await page.waitForFunction((s) => document.querySelector(s)?.closest("section")?.getAttribute("aria-labelledby") === "group-preparing", sel(A));
  const anims = await page.evaluate((s) => document.querySelector(s).getAnimations().length, sel(A));
  check("reduced motion: row jumps, no animation", anims === 0, String(anims));
  await page.context().close();
}

// Courier: someone else claims first -> 409 toast + refresh
{
  const page = await signIn("Courier");
  check("courier CLS < 0.1", (await page.evaluate(() => window.__cls)) < 0.1);
  check("accepted order listed", (await page.locator(sel(B2)).count()) === 1);
  const login = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "courier@hatch.test", password: PW }) }).then((r) => r.json());
  const res = await fetch(`${API}/orders/${B2}/claim`, { method: "POST", headers: { Authorization: `Bearer ${login.access_token}` } });
  check("API claim ok", res.ok, String(res.status));
  // Note: same courier account; the backend answers 409 for a second claim either way
  await page.locator(sel(B2)).getByRole("button", { name: /Take this delivery/ }).click();
  await page.waitForTimeout(800);
  const t = (await page.locator('[role="status"][aria-live="polite"]').allTextContents()).join(" ");
  check("409 friendly toast", t.includes("Another courier took that one first"), t);
  check("list refreshed", (await page.locator(sel(B2)).count()) === 0);
  await page.goto(BASE + "/courier/deliveries");
  await page.waitForTimeout(800);
  const waiting = await page.locator(sel(B2)).getByText("Waiting for the restaurant").count();
  check("not-ready delivery explains waiting, no button", waiting === 1 && (await page.locator(sel(B2)).getByRole("button").count()) === 0);
  await page.screenshot({ path: OUT + "/courier-waiting.png" });
  check("no errors", page.errs.length === 0, page.errs.join(" | "));
  await page.context().close();
}

// Admin 390 CLS
{
  const page = await signIn("Admin", { viewport: { width: 390, height: 844 } });
  check("admin CLS < 0.1", (await page.evaluate(() => window.__cls)) < 0.1, String(await page.evaluate(() => window.__cls)));
  await page.screenshot({ path: OUT + "/admin-orders-390b.png" });
  await page.context().close();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
await browser.close();
