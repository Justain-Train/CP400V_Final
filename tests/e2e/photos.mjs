// Stock photos: every restaurant card and menu dish photo loads (naturalWidth > 0) with non-empty alt text, comes
// from this origin (/images/...), causes no CSP violation and no layout shift; missing files are real 404s; the
// fade-in is opacity-only and off under reduced motion. Laptop (1440) and phone (390).
// Usage: node photos.mjs [screenshot-dir]
import { chromium } from "playwright-core";
import { API, BASE, CHROME_PATH, DEMO_PASSWORD, outDir } from "./config.mjs";
const OUT = outDir(process.argv[2]);
if (!DEMO_PASSWORD) { console.error("DEMO_PASSWORD not found (set it, or create prototype/.env)"); process.exit(2); }
const browser = await chromium.launch({ executablePath: CHROME_PATH });
const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " :: " + extra : ""}`); };

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await ctx.newPage();
  page.errs = [];
  page.on("console", (m) => { if (m.type() === "error") page.errs.push(m.text()); });
  page.on("pageerror", (e) => page.errs.push(String(e)));
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    window.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(BASE + "/sign-in");
  await page.getByRole("button", { name: /Sign in as Customer/ }).click();
  await page.waitForURL(BASE + "/restaurants");
  return page;
}

/** Scrolls each matching image into view (they are lazy) and waits until it has finished loading or failed. */
async function inspectImages(page, selector) {
  const imgs = page.locator(selector);
  const n = await imgs.count();
  for (let i = 0; i < n; i++) await imgs.nth(i).scrollIntoViewIfNeeded();
  await page.waitForFunction((s) => [...document.querySelectorAll(s)].every((img) => img.complete), selector, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(250); // let the 200ms fade finish before screenshots
  return page.evaluate((s) => [...document.querySelectorAll(s)].map((img) => ({
    src: img.getAttribute("src"), alt: img.getAttribute("alt") ?? "", w: img.naturalWidth, h: img.naturalHeight,
    lazy: img.getAttribute("loading"), wAttr: img.getAttribute("width"), hAttr: img.getAttribute("height"),
    opacity: getComputedStyle(img).opacity, transition: getComputedStyle(img).transitionDuration,
  })), selector);
}
const good = (list) => list.length > 0 && list.every((i) => i.w > 0 && i.alt.trim().length > 0 && /^\/images\//.test(i.src) && i.wAttr && i.hAttr);
const bad = (list) => list.filter((i) => !(i.w > 0 && i.alt.trim().length > 0)).map((i) => `${i.src} w=${i.w} alt="${i.alt}"`).join(", ");

for (const [label, viewport] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]]) {
  const page = await newPage({ viewport });
  await page.locator("main ul li a").first().waitFor();
  const cards = await inspectImages(page, "main ul li a img");
  check(`${label}: 3 restaurant photos load with alt`, cards.length === 3 && good(cards), bad(cards) || `${cards.length} imgs`);
  check(`${label}: card photos lazy with width/height`, cards.every((i) => i.lazy === "lazy" && i.wAttr === "1200" && i.hAttr === "800"));
  check(`${label}: card photos fully faded in`, cards.every((i) => i.opacity === "1"), cards.map((i) => i.opacity).join(","));
  check(`${label}: list has no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${OUT}/photos-list-${label}.png`, fullPage: label === "390" });

  const links = await page.locator("main ul li a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  for (const href of links) {
    await page.goto(BASE + href);
    await page.getByRole("button", { name: /^Add / }).first().waitFor();
    const name = (await page.locator("main h1").first().textContent())?.trim();
    const hero = await inspectImages(page, "main header img");
    check(`${label}: ${name} header photo loads with alt`, hero.length === 1 && good(hero), bad(hero));
    const dishes = await inspectImages(page, "main section ul li img");
    const rows = await page.locator("main section ul li").count();
    check(`${label}: ${name} every dish photo loads with alt (${dishes.length}/${rows})`, dishes.length === rows && good(dishes), bad(dishes));
    // Text never sits on the photo: the h1 must not overlap the header image
    const overlap = await page.evaluate(() => {
      const a = document.querySelector("main header h1")?.getBoundingClientRect();
      const b = document.querySelector("main header img")?.getBoundingClientRect();
      if (!a || !b) return true;
      return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
    });
    check(`${label}: ${name} headline is not on the photo`, !overlap);
    check(`${label}: ${name} no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.evaluate(() => window.scrollTo(0, 0));
    if (href === links[0]) await page.screenshot({ path: `${OUT}/photos-menu-${label}.png`, fullPage: label === "390" });
  }
  const csp = await page.evaluate(() => window.__csp);
  check(`${label}: no CSP violations`, csp.length === 0, csp.join(" | "));
  check(`${label}: no console errors`, page.errs.length === 0, page.errs.join(" | "));
  await page.context().close();
}

// Layout shift while the menu and its photos load (fresh context, slow-ish network not simulated)
{
  const page = await newPage();
  await page.locator("main ul li a").first().click();
  await page.getByRole("button", { name: /^Add / }).first().waitFor();
  await page.waitForTimeout(800);
  const cls = await page.evaluate(() => window.__cls);
  check("menu CLS < 0.1 with photos", cls < 0.1, cls.toFixed(4));
  await page.context().close();
}

// Reduced motion: no fade on the photos
{
  const page = await newPage({ reducedMotion: "reduce" });
  await page.locator("main ul li a img").first().waitFor({ state: "attached" });
  const t = await page.locator("main ul li a img").first().evaluate((img) => { const c = getComputedStyle(img); return `${c.transitionProperty} ${c.transitionDuration}`; });
  check("reduced motion: photo has no fade", /^none /.test(t) || / 0s$/.test(t), t);
  await page.context().close();
}

// Served by Nginx from the frontend image: real types, security headers, real 404s (never index.html)
{
  const r = await fetch(`${BASE}/images/items/elote.jpg`);
  const csp = r.headers.get("content-security-policy") || "";
  check("elote.jpg 200 image/jpeg", r.status === 200 && r.headers.get("content-type") === "image/jpeg", `${r.status} ${r.headers.get("content-type")}`);
  check("image response has nosniff and CSP img-src 'self' data:", r.headers.get("x-content-type-options") === "nosniff" && csp.includes("img-src 'self' data:"), csp);
  const miss = await fetch(`${BASE}/images/items/not-a-dish.jpg`);
  check("missing image is a 404, not the SPA", miss.status === 404, String(miss.status));
  const credits = await fetch(`${BASE}/images/CREDITS.md`);
  check("photo credits ship with the image", credits.status === 200);
  const login = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "customer@hatch.test", password: DEMO_PASSWORD }) }).then((x) => x.json());
  const list = await fetch(`${API}/restaurants`, { headers: { Authorization: `Bearer ${login.access_token}` } }).then((x) => x.json());
  check("API: every restaurant has image_path and image_alt", list.every((x) => /^\/images\//.test(x.image_path) && x.image_alt), JSON.stringify(list.map((x) => x.image_path)));
}

const passed = results.filter(Boolean).length;
console.log(`${passed}/${results.length} passed`);
await browser.close();
process.exit(passed === results.length ? 0 : 1);
