# Hatch: local prototype (Appendix A)

This README accompanies Appendix A of the group report. Two tags are used throughout: [PROTOTYPE] marks what is
built and running in this folder, and [PROPOSED] marks what is part of the cloud design (Figure 1) only.

## A.1 What Hatch is

Hatch is the food delivery platform designed in the group report. Customers browse restaurants, order and track the
order; restaurants accept and prepare orders; couriers claim and deliver them; admins see all orders and users.

This folder is the Phase 3 prototype: a simplified, local version of the proposed architecture in **exactly three
Docker Compose containers** (one Nginx frontend, one backend, one PostgreSQL database), matching report Section 5. It
shows (1) service communication, browser → Nginx → backend → PostgreSQL, (2) data that survives
`docker compose down` / `up`, and (3) a real, checkable control for each security area where the report allows one.

Every requirement has a thin but real slice [PROTOTYPE]: register and sign in (FR1), browse restaurants and menus
(FR2), place an order with totals computed by the backend and an `Idempotency-Key` (FR3), restaurant accept/reject and status
updates (FR4), courier claims a delivery (FR5), tracking with a timestamped status history (FR6), courier pickup and
delivery (FR7), read-only admin views (FR8). There is no payment step (A6).

**Image credits.** Restaurant and dish photos are free-licence stock photos (Unsplash License and Pexels License),
bundled inside the frontend image and served by Nginx from `/images/`. They illustrate the dishes; they are not
photos of real restaurants (the restaurants are fictional). Photographers, sources, licences and alt text:
[`frontend/public/images/CREDITS.md`](frontend/public/images/CREDITS.md).

## A.2 How the prototype represents the proposed architecture (Figure 1)

```
 Browser ── http://localhost:8080 (127.0.0.1 only)
    │
    ▼
 frontend  Nginx (unprivileged): serves the React app, reverse-proxies /api/  →  http://backend:8000/
    │      network: frontend_net  ("app subnet")
    ▼
 backend   one FastAPI container: auth, restaurant + menu, order, delivery + tracking, admin routers
    │      networks: frontend_net, backend_net
    ▼
 db        PostgreSQL 16, named volume pgdata
           network: backend_net (internal: true, "data subnet"; no route in or out)
```

| Component in Figure 1 | Prototype equivalent | Status |
|---|---|---|
| Load balancer and entry point | Nginx reverse proxy on `localhost:8080` | Simplified |
| Frontend service | Nginx serving the static UI (React build) | Implemented |
| Backend services (5 services) | One FastAPI container, one router per service (`backend/app/routers/`) | Simplified |
| Database | PostgreSQL 16 primary, named volume `pgdata` | Simplified (no standby) |
| Object or file storage | None | Not implemented |
| Caching | None | Not implemented |
| Network segmentation | `frontend_net` and internal `backend_net` | Simplified |
| Monitoring and logging | JSON logs to stdout, healthchecks on all three services | Simplified |
| Automatic scaling and failover | None (`restart: unless-stopped` only) | Not implemented |
| Message queue and notification worker | None (`order_events` table records every status change) | Not implemented |
| Secrets manager | Compose file-based secrets under `/run/secrets` | Simplified |

**Proposed only, not in the prototype [PROPOSED]:** DNS, CDN and WAF, cloud load balancer with TLS, multiple
backend replicas across availability zones and automatic scaling, managed database standby replica and failover,
Redis cache, object storage, message queue and notification worker, secrets manager with rotation, IAM, central
monitoring and logging service, backups and recovery, payment provider, maps API, SMS and email.

### Images

| Service | Base image (pinned tag) | Source | Build |
|---|---|---|---|
| frontend (build stage) | `node:24-alpine` | Docker Official Image | Runs `npm ci` with the committed `package-lock.json`, then `npm run build` (TypeScript check + Vite). The stage is discarded. |
| frontend (runtime) | `nginxinc/nginx-unprivileged:1.27-alpine` | Image maintained by NGINX | Receives only the built `dist/` files and `nginx.conf`; no Node, no `node_modules`; runs as UID 101 on port 8080 |
| backend | `python:3.12-slim` (build and runtime stages) | Docker Official Image | Pinned `requirements.txt` installed into a virtualenv in the build stage; runtime gets the virtualenv and `app/` only; runs as UID 10001 |
| db | `postgres:16-alpine` | Docker Official Image | Not built; `db/init/` scripts run once on an empty volume |

These are trusted publishers (Docker Official Images and the NGINX-maintained unprivileged image), on small
slim/alpine bases, pinned to a version tag and never `latest`. To take base-image security updates
[PROTOTYPE, manual]: `docker compose build --pull` then `docker compose up -d`; to move to a newer version, change the
tag in the Dockerfile or `compose.yaml` and rebuild. Image scanning in CI, scheduled rebuilds when a base image
changes, and digest pinning are [PROPOSED].

## A.3 Prerequisites

- Docker Desktop (Windows 10/11 or macOS) or Docker Engine (Linux), running, with **Compose v2** (`docker compose version`).
- About 1 GB free disk space for images.
- **Internet access for the first build**: Docker pulls the four base images, and the frontend build stage runs
  `npm ci` to download the npm packages pinned in `frontend/package-lock.json`. After that the app runs offline;
  nothing is loaded from other sites at runtime.
- Free host port 8080 (or any other port, see A.4 step 3).
- Tested on macOS 27 (Apple silicon) with Docker Desktop, Docker Engine 29.8.0 and Docker Compose 5.5.1.

## A.4 Setup and run

All commands run in this folder (`prototype/`). PowerShell is shown first, Git Bash/Linux/macOS second.

1. **Generate the secrets** (random database passwords and token key in `secrets/*.txt`; values are never printed;
   existing files are kept unless you add `-Force` / `--force`):
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\generate-secrets.ps1
   ```
   ```bash
   sh scripts/generate-secrets.sh
   ```
2. **Create `.env`** from the template (only if `.env` doesn't exist yet; these commands won't overwrite one):
   ```powershell
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   ```
   ```bash
   [ -f .env ] || cp .env.example .env
   ```
3. **Port (only if 8080 is taken).** The app is published on `127.0.0.1:8080`. If another program already uses
   8080, add `HATCH_HTTP_PORT=8081` (or any free port) to `.env` and use that port in every URL below. The app is
   always bound to localhost only.
4. **Build and start:**
   ```powershell
   docker compose up -d --build
   ```
   The first build takes a few minutes. Startup order is enforced by healthchecks: `db` → `backend` → `frontend`.
5. **Open** <http://localhost:8080> (or `http://localhost:<HATCH_HTTP_PORT>`).

Stop and start again:

| Command | Effect |
|---|---|
| `docker compose down` | Stops and removes the containers. **Data is kept** in the `pgdata` volume. |
| `docker compose up -d` | Starts again with the same data. |
| `docker compose down -v` | **Deletes the `pgdata` volume and every account and order in it.** Use only for a clean start. |

### Demo accounts

The backend creates these on its first start (when the `users` table is empty). All share the demo password set
as `DEMO_PASSWORD` in `.env.example`. That password is **public by design and for the demo only**: the one-click
"Demo sign-in" buttons on the sign-in page use it, so it is built into the browser bundle. It protects nothing
real. The real secrets (database passwords, token key) are only in `secrets/*.txt` and never reach the frontend.

| Email | Role |
|---|---|
| `customer@hatch.test` | Customer |
| `spadina@hatch.test` | Restaurant: Spadina Noodle Bar (the Demo sign-in "Restaurant" button) |
| `ossington@hatch.test` | Restaurant: Ossington Taqueria |
| `danforth@hatch.test` | Restaurant: Danforth Souvlaki House |
| `courier@hatch.test` | Courier |
| `admin@hatch.test` | Admin |

New customers can also create an account on the sign-in page. Changing `DEMO_PASSWORD` later has no effect on
existing accounts; it applies after `docker compose down -v` (which deletes all data). `VITE_DEMO_MODE=false` in
`.env` builds the frontend without the Demo sign-in panel and without the password.

## A.5 Verification (Table A1)

Run from `prototype/` with the stack up. On Windows PowerShell, type `curl.exe`, not `curl` (in Windows PowerShell
`curl` is an alias for `Invoke-WebRequest`). Replace 8080 if you set `HATCH_HTTP_PORT`.

**Table A1. Prototype verification steps**

| # | Step | Command or action | Expected result |
|---|---|---|---|
| 1 | Services running | `docker compose ps` | Exactly three services, `frontend`, `backend`, `db`, each with STATUS `Up … (healthy)` (state running, health healthy) |
| 2 | Frontend reachable | Open `http://localhost:8080` | The Hatch sign-in page with a separate "Demo sign-in" panel; footer reads "Local prototype: 3 containers (Nginx, backend, PostgreSQL)" |
| 3 | Frontend reaches backend | `curl.exe -s http://localhost:8080/api/health` | `{"status":"ok","db":"ok"}` (Nginx proxied the request to the backend, which queried PostgreSQL) |
| 4 | Backend reaches database | In the browser: "Sign in as Customer", open a restaurant, add a dish, go to checkout, enter an address, **Place order**, then open **My orders** | The new order is listed with status **Placed**, with the subtotal, delivery fee, 13% HST and total calculated by the backend |
| 5 | Data persists | `docker compose down`, then `docker compose up -d`; wait for step 1 to show healthy; reload My orders | The order from step 4 is still listed, unchanged |
| 6 | Logs available | `docker compose logs frontend` and `docker compose logs backend` | One JSON line per request. Nginx (`"source":"nginx"`) shows the page load of step 2; the backend (`"msg": "request"`) shows `/health`, `/auth/login`, `/orders` and `/orders/mine` from steps 3 and 4, with method, status, duration and user id. No tokens or passwords appear. |

> **Warning:** `docker compose down -v` deletes the `pgdata` volume and with it every order. Use plain
> `docker compose down` for step 5.

Notes: Nginx strips the `/api` prefix before proxying, so backend log paths have no `/api`. Opening the sign-in page
(step 2) is served by Nginx alone, which is why step 6 reads both logs. Logs are removed with the containers, so read
them before step 5's `down`.

**Additional checks (security and isolation)**

Run these in PowerShell. In Git Bash, prefix commands that pass container paths (such as `/srv/x` or `/run/secrets`) with `MSYS_NO_PATHCONV=1`, or Git Bash rewrites them into Windows paths.

| Check | Command | Expected result |
|---|---|---|
| Only the frontend publishes a port, on localhost | `docker compose ps --format "table {{.Service}}\t{{.Ports}}"` | `frontend` shows `127.0.0.1:8080->8080/tcp`; `backend` and `db` show only internal ports (`8000/tcp`, `5432/tcp`), nothing mapped to the host |
| Database not reachable from the host | `docker compose port db 5432` and (PowerShell) `Test-NetConnection 127.0.0.1 -Port 5432` | No host mapping (Compose prints an error or `:0`, depending on version); `TcpTestSucceeded : False` (unless a separate PostgreSQL is installed on the host) |
| Database network is internal | `docker network inspect hatch_backend_net --format "{{.Internal}}"` | `true` |
| Backend runs as non-root | `docker compose exec backend id -u` | `10001` |
| Frontend runs as non-root | `docker compose exec frontend id -u` | `101` |
| Read-only root filesystem | `docker compose exec backend touch /srv/x` | `touch: cannot touch '/srv/x': Read-only file system` |
| Secrets are files, not variables | `docker compose exec backend ls /run/secrets` | `app_db_password  jwt_secret` (values are never printed or logged) |
| Security headers and CSP | `curl.exe -sI http://localhost:8080/` | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Content-Security-Policy: default-src 'self'; …` |
| No token, no data | `curl.exe -s -o NUL -w "%{http_code}" http://localhost:8080/api/orders/mine` (Git Bash: `-o /dev/null`) | `401` |
| Resource limits | `docker stats --no-stream` | Memory limits 128 MiB (frontend), 256 MiB (backend), 512 MiB (db) |
| Data volume exists | `docker volume ls` | `hatch_pgdata` |

The same checks, plus the full order lifecycle across all four roles, idempotency, the 403 ownership rules and an
illegal transition (409), are automated in the repository's `tests/smoke_test.py` (not part of this folder).

## A.6 Security: implemented in the prototype vs proposed for the cloud

| Area | Implemented in the prototype [PROTOTYPE] (where) | Proposed for the cloud deployment [PROPOSED] |
|---|---|---|
| Authentication and authorization | bcrypt password hashes; HS256 signed tokens (PyJWT) with a 60-minute expiry, key from a Compose secret; role check on every non-public endpoint; ownership checks (restaurants act only on their own orders, couriers only on claimed orders, customers see only their own) (`backend/app/auth.py`, `backend/app/routers/`) | Managed identity provider, IAM, MFA, TLS |
| Network exposure and port restrictions | Only `frontend` publishes a port, bound to `127.0.0.1`; `backend` and `db` publish nothing; `db` only on `backend_net` (`internal: true`) (`compose.yaml`) | Security groups per subnet, WAF, TLS at the load balancer, VPC |
| Container privileges | Backend runs as UID 10001; frontend uses the unprivileged Nginx image (UID 101); `no-new-privileges` on all; `cap_drop: ALL` (db adds back only the five capabilities its entrypoint needs); read-only root filesystem with `tmpfs` for frontend and backend (`compose.yaml`, `backend/Dockerfile`) | Hardened images, orchestrator admission policy |
| Secrets and credentials | Database superuser password, `app_user` password and token key are Compose secrets mounted under `/run/secrets` and read via `*_FILE` variables; generated by `scripts/generate-secrets.{ps1,sh}`; `secrets/*.txt` and `.env` are gitignored and excluded from build contexts; secrets are never logged. The demo password is public by design (A.4). (`compose.yaml`, `backend/app/config.py`, `db/init/01-roles.sh`, `.gitignore`, `.dockerignore`) | Cloud secrets manager with rotation |
| Image vulnerabilities | Docker Official Images and the NGINX-maintained image only; pinned tags, never `latest`; slim/alpine bases; multi-stage builds (the Node build stage and the Python build stage are discarded); pinned Python packages; npm packages pinned by a committed lockfile and installed with `npm ci`; `.dockerignore` (`frontend/Dockerfile`, `backend/Dockerfile`, `backend/requirements.txt`, `frontend/package-lock.json`) | Image scanning in CI, scheduled rebuilds on base-image updates, digest pinning |
| Data protection | Parameterized SQL only; input validation with length limits (Pydantic, plus database `CHECK` constraints); totals computed by the backend from menu prices; backend uses `app_user` (no superuser, no DDL, only the table rights it needs); no card data stored; Nginx security headers and a strict Content Security Policy (photos are bundled and served from the same origin, so `img-src 'self' data:` needs no outside host; image paths are constrained to `/images/...` by a database `CHECK`) (`backend/app/`, `db/init/`, `frontend/nginx.conf`) | TLS in transit, encryption at rest, data kept in a Canadian region (A7) |
| Logging and monitoring | Nginx JSON access log and backend JSON request log to stdout (no tokens, passwords or query strings); healthchecks on all three services; `order_events` audit trail of every status change (`frontend/nginx.conf`, `backend/app/logging.py`, `db/init/02-schema.sql`) | Central monitoring and logging, activity log monitoring, intrusion detection |
| Backup and recovery | **Not implemented in the prototype** (report Section 7.3). Data persists only on the `pgdata` volume; `docker compose down -v` or losing the volume loses the data. | Standby replica with automatic failover, scheduled backups to object storage |
| Resource isolation | CPU, memory and process (`pids`) limits on every service; separate `frontend_net` and internal `backend_net` (`compose.yaml`) | Security groups, separate subnets, per-service database accounts |

## A.7 Limitations

- **Single host.** Everything runs on one machine, so node failure, automatic scaling, failover and geographic
  redundancy cannot be demonstrated.
- **One backend instance** (report Section 7.2). If it stops, the API is down until Docker restarts it
  (`restart: unless-stopped`). The five backend services share one process and one database account.
- **No standby database and no backups** (report Section 7.3). Losing the `pgdata` volume, or running
  `docker compose down -v`, loses all data.
- **No TLS.** Plain HTTP on localhost only; tokens would need TLS on any real network.
- **Payment is simulated.** There is no payment step; an order is placed without payment (A6). No card data is stored.
- **No real courier location or maps.** Tracking shows status and timestamps and refreshes by polling; the arrival
  range is the restaurant's fixed preparation-and-delivery window, not a live estimate.
- **No notifications** (no SMS, email or push; no message queue). Screens poll for changes.
- **Demo data and demo password.** Seeded restaurants and accounts; the demo password is public (A.4).
- **No caching, object storage, CDN or WAF.** The restaurant and dish photos are a fixed set of stock files baked into
  the frontend image; there are no uploads, and changing a photo means rebuilding the frontend image.
- **Not load tested.** Resource limits are set, but performance under real traffic is not measured.

## Files

| Path | Purpose |
|---|---|
| `compose.yaml` | The three services, networks, volume and secrets |
| `.env.example` | Template for `.env` (no real secrets) |
| `scripts/generate-secrets.ps1`, `scripts/generate-secrets.sh` | Create `secrets/*.txt` |
| `secrets/` | Generated secret files (gitignored); see `secrets/README.md` |
| `frontend/` | `Dockerfile` (Node build stage → unprivileged Nginx), `nginx.conf`, React + Vite source in `src/`, self-hosted fonts in `public/fonts/` (licences in `licenses/`), bundled stock photos in `public/images/` (credits in `public/images/CREDITS.md`) |
| `backend/` | `Dockerfile` (multi-stage, non-root), pinned `requirements.txt`, FastAPI app in `app/` |
| `db/init/` | `01-roles.sh` (least-privilege `app_user`), `02-schema.sql`, `03-seed.sql` (three restaurants and their menus, with photo paths and alt text); run once on an empty volume |
