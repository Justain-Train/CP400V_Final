"""Creates the demo accounts on first start, only when the users table is empty (PRD Section 5 seed data).
The password comes from DEMO_PASSWORD in .env, so no password hash is stored in the repository."""
import logging
import time

from .auth import hash_password
from .config import get_settings
from .db import get_pool

log = logging.getLogger("hatch.bootstrap")

# Restaurant accounts are matched to the seeded restaurants by name
RESTAURANT_EMAILS = {
    "Spadina Noodle Bar": "spadina@hatch.test",
    "Ossington Taqueria": "ossington@hatch.test",
    "Danforth Souvlaki House": "danforth@hatch.test",
}


def create_demo_users(attempts: int = 15) -> None:
    password = get_settings().demo_password
    if not password:
        log.warning("DEMO_PASSWORD is not set; demo accounts were not created")
        return
    if not 8 <= len(password.encode("utf-8")) <= 72:
        log.warning("DEMO_PASSWORD must be 8 to 72 bytes; demo accounts were not created")
        return

    for attempt in range(1, attempts + 1):
        try:
            with get_pool().connection() as conn:
                # One backend only, but lock anyway so a restart during startup cannot double-insert
                conn.execute("SELECT pg_advisory_xact_lock(4242)")
                if conn.execute("SELECT EXISTS (SELECT 1 FROM users) AS present").fetchone()["present"]:
                    log.info("users table not empty; demo accounts left as they are")
                    return
                pw_hash = hash_password(password)  # one hash shared by all demo accounts
                rows = [("customer@hatch.test", "customer", "Demo Customer", None)]
                for r in conn.execute("SELECT id, name FROM restaurants ORDER BY id").fetchall():
                    email = RESTAURANT_EMAILS.get(r["name"], f"restaurant{r['id']}@hatch.test")
                    rows.append((email, "restaurant", r["name"], r["id"]))
                rows.append(("courier@hatch.test", "courier", "Demo Courier", None))
                rows.append(("admin@hatch.test", "admin", "Demo Admin", None))
                with conn.cursor() as cur:
                    cur.executemany(
                        "INSERT INTO users (email, password_hash, role, display_name, restaurant_id)"
                        " VALUES (%s, %s, %s, %s, %s)",
                        [(email, pw_hash, role, name, rid) for email, role, name, rid in rows],
                    )
                log.info("demo accounts created", extra={"count": len(rows)})
                return
        except Exception as exc:  # database not reachable yet
            log.warning("demo account setup waiting for database", extra={"attempt": attempt, "error": type(exc).__name__})
            time.sleep(2)
    log.error("demo accounts were not created: database unavailable")
