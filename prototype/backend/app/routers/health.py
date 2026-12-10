"""GET /health: proves browser -> Nginx -> backend -> PostgreSQL with one request (R-COMM-3)."""
from fastapi import APIRouter
from fastapi.responses import JSONResponse

from ..db import get_pool

router = APIRouter(tags=["health"])


@router.get("/health")
def health():
    try:
        with get_pool().connection(timeout=3) as conn:
            conn.execute("SELECT 1").fetchone()
    except Exception:
        return JSONResponse({"status": "error", "db": "unavailable"}, status_code=503)
    return {"status": "ok", "db": "ok"}
