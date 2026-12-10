# tests/e2e: browser checks (not submitted)

Headless browser walk-throughs of the Hatch web app, written while the screens were built. They drive your
**locally installed Chrome** through [`playwright-core`](https://www.npmjs.com/package/playwright-core) (no browser
download), print `PASS`/`FAIL` per check, and save screenshots. They run against the live stack, through Nginx.

| Script | Covers | Arguments |
|---|---|---|
| `b1.mjs` | Demo sign-in for each role, role route guards, 401 back to sign-in, deep link after sign-in, create account, phone layout | `[screenshot-dir]` |
| `b2c.mjs` | Customer flow: restaurants, search, menu and cart, checkout quote and retry, tracking, cancel, 403/404 pages, phone layout | `[screenshot-dir]` |
| `staff.mjs` | Restaurant board, courier screens, admin tables at 1440 px and 390 px, reduced motion, small targets | `<screenshot-dir> <placed-order-id>` |
| `staff2.mjs` | Row motion and reduced motion, 409 on double claim, layout shift on load, keyboard reach | `<placed-order-id> <accepted-order-id> [demo-password]` |
| `photos.mjs` | Every restaurant card, menu header and dish photo loads with alt text, no CSP violations, no overflow or layout shift, reduced motion, `/images/` headers and 404s | `[screenshot-dir]` |
| `make-orders.mjs` | Creates the two Spadina Noodle Bar orders `staff.mjs`/`staff2.mjs` need, through the normal API | none |
| `config.mjs` | Shared settings (below) | |

## Run

Start the stack first (`cd prototype; docker compose up -d --build`). Then, from this folder:

```powershell
npm ci                      # installs playwright-core 1.65.2 from package-lock.json (needs internet once)
node b1.mjs
node b2c.mjs
node photos.mjs
node make-orders.mjs        # prints PLACED=<id> and ACCEPTED=<id>
node staff.mjs out <PLACED id>
node staff2.mjs <PLACED id> <ACCEPTED id>
```

Use a fresh `PLACED` order for each `staff.mjs`/`staff2.mjs` run (both scripts move the order along). `b1.mjs`
registers a new customer each run, and every script leaves extra orders in the database; start clean with
`docker compose down -v` if that matters (this **deletes all data**).

## Settings

| Variable | Default |
|---|---|
| `BASE_URL` | `http://localhost:<port>`; the port comes from `HATCH_HTTP_PORT` in the environment, else in `prototype/.env`, else `8080` |
| `API_URL` | `<BASE_URL>/api` |
| `DEMO_PASSWORD` | `DEMO_PASSWORD` from `prototype/.env` (the public, demo-only password; not a secret) |
| `CHROME_PATH` | `C:/Program Files/Google/Chrome/Application/chrome.exe` on Windows (Edge works too: `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`) |
| `OUT` | screenshot folder when no argument is given; default `tests/e2e/out/` |

Example for a stack on port 8081: `$env:BASE_URL = "http://localhost:8081"; node b1.mjs` (PowerShell) or
`BASE_URL=http://localhost:8081 node b1.mjs` (Git Bash).

Exit code: `b1.mjs`, `b2c.mjs` and `photos.mjs` exit 1 when a check fails; `staff.mjs` and `staff2.mjs` print `n/m passed` (read it).
`node_modules/` and `out/` are not committed.
