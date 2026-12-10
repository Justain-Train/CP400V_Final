// Sign-in and role routing: demo sign-in per role, route guards, 401 handling, create account, phone layout.
// Usage: node b1.mjs [screenshot-dir]
import { chromium } from "playwright-core";
import { BASE, CHROME_PATH, outDir } from "./config.mjs";
const OUT = outDir(process.argv[2]);
const browser = await chromium.launch({ executablePath: CHROME_PATH });
const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " :: " + extra : ""}`); };

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await ctx.newPage();
  page.consoleErrors = [];
  page.on("console", (m) => { if (m.type() === "error") page.consoleErrors.push(m.text()); });
  page.on("pageerror", (e) => page.consoleErrors.push(String(e)));
  return page;
}

const roles = [
  { btn: "Sign in as Customer", url: "/restaurants", h1: "What are you hungry for?", pill: "Customer" },
  { btn: "Sign in as Restaurant", url: "/restaurant", h1: "Incoming orders", pill: "Restaurant" },
  { btn: "Sign in as Courier", url: "/courier", h1: "Available deliveries", pill: "Courier" },
  { btn: "Sign in as Admin", url: "/admin/orders", h1: "All orders", pill: "Admin" },
];
for (const r of roles) {
  const page = await newPage();
  await page.goto(BASE + "/sign-in");
  await page.getByRole("button", { name: new RegExp(r.btn) }).click();
  await page.waitForURL(BASE + r.url, { timeout: 5000 }).catch(() => {});
  const h1 = await page.locator("h1").first().textContent();
  const pill = await page.locator("header").getByText(r.pill, { exact: true }).first().isVisible();
  const token = await page.evaluate(() => !!JSON.parse(sessionStorage.getItem("hatch.session") || "{}").token);
  check(`demo ${r.pill} lands on ${r.url}`, page.url() === BASE + r.url && h1 === r.h1 && pill && token, `${page.url()} h1=${h1} pill=${pill} token=${token}`);
  await page.screenshot({ path: `${OUT}/home-${r.pill.toLowerCase()}.png` });
  // Wrong-role route bounces home
  await page.goto(BASE + (r.pill === "Admin" ? "/restaurants" : "/admin/users"));
  await page.waitForTimeout(300);
  check(`${r.pill} blocked from other role route`, page.url() === BASE + r.url, page.url());
  // Sign out
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(BASE + "/sign-in");
  const cleared = await page.evaluate(() => sessionStorage.getItem("hatch.session") === null);
  check(`${r.pill} sign out clears session`, cleared);
  check(`${r.pill} no console errors`, page.consoleErrors.length === 0, page.consoleErrors.join(" | "));
  await page.context().close();
}

// Deep link while signed out -> sign in -> returns to the deep link
{
  const page = await newPage();
  await page.goto(BASE + "/orders/abc");
  await page.waitForURL(BASE + "/sign-in");
  await page.getByRole("button", { name: /Sign in as Customer/ }).click();
  await page.waitForURL(BASE + "/orders/abc", { timeout: 5000 }).catch(() => {});
  check("deep link returns after sign-in", page.url() === BASE + "/orders/abc", page.url());
  await page.context().close();
}

// Wrong password: error tied to the password field
{
  const page = await newPage();
  await page.goto(BASE + "/sign-in");
  await page.getByLabel("Email").fill("customer@hatch.test");
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForTimeout(800);
  const pw = page.getByLabel("Password");
  const invalid = await pw.getAttribute("aria-invalid");
  const described = await pw.getAttribute("aria-describedby");
  const errText = described ? await page.locator(`[id="${described.split(" ").pop()}"]`).textContent() : "";
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("type"));
  check("wrong password error tied to field", invalid === "true" && /incorrect/.test(errText || "") && focused === "password", `${invalid} ${errText} focus=${focused}`);
  // Empty submit
  await page.getByLabel("Email").fill("");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const eInvalid = await page.getByLabel("Email").getAttribute("aria-invalid");
  check("empty email flagged", eInvalid === "true");
  await page.screenshot({ path: `${OUT}/signin-errors.png` });
  await page.context().close();
}

// 401: tampered token -> back to sign-in with the expired note
{
  const page = await newPage();
  await page.goto(BASE + "/sign-in");
  await page.evaluate(() => sessionStorage.setItem("hatch.session", JSON.stringify({ token: "bad.token.value", expiresAt: Date.now() + 3600e3, user: { id: 1, email: "x@hatch.test", role: "customer", display_name: "X", restaurant_id: null } })));
  await page.goto(BASE + "/restaurants");
  await page.waitForURL(BASE + "/sign-in", { timeout: 5000 }).catch(() => {});
  const note = await page.getByText("Your session ended").isVisible().catch(() => false);
  check("401 sends user to sign-in with note", page.url() === BASE + "/sign-in" && note, page.url());
  await page.context().close();
}

// Create account (unique email), lands as customer
{
  const page = await newPage();
  await page.goto(BASE + "/create-account");
  await page.getByLabel("Your name").fill("B1 Check");
  await page.getByLabel("Email").fill(`b1-${Date.now()}@hatch.test`);
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  const pwErr = await page.getByLabel("Password").getAttribute("aria-invalid");
  check("short password flagged before request", pwErr === "true");
  await page.getByLabel("Password").fill("a-long-enough-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(BASE + "/restaurants", { timeout: 5000 }).catch(() => {});
  check("create account lands on restaurants", page.url() === BASE + "/restaurants", page.url());
  await page.context().close();
}

// Keyboard: first Tab reaches the skip link; focus is visible; target sizes >= 44px
{
  const page = await newPage();
  await page.goto(BASE + "/sign-in");
  await page.keyboard.press("Tab");
  const first = await page.evaluate(() => ({ t: document.activeElement?.textContent, o: getComputedStyle(document.activeElement).outlineStyle }));
  check("first Tab is the skip link with a visible outline", first.t === "Skip to content" && first.o !== "none", JSON.stringify(first));
  const small = await page.evaluate(() => [...document.querySelectorAll("a,button,input")].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 44 || r.width < 44) && !(el.tagName === "A" && el.closest("p")); }).map((el) => `${el.tagName}:${(el.textContent || el.getAttribute("name") || "").trim().slice(0, 20)}:${Math.round(el.getBoundingClientRect().height)}`));
  check("all controls (except inline text links) are >= 44px", small.length === 0, small.join(", "));
  await page.context().close();
}

// Phone width + reduced motion
{
  const page = await newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await page.goto(BASE + "/sign-in");
  await page.getByRole("button", { name: /Sign in as Customer/ }).click();
  await page.waitForURL(BASE + "/restaurants");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check("phone: no horizontal overflow", !overflow);
  await page.screenshot({ path: `${OUT}/phone-customer.png`, fullPage: true });
  await page.context().close();
}

await browser.close();
const fails = results.filter((x) => !x).length;
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
