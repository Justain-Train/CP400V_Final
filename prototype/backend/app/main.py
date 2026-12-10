"""Hatch backend: one FastAPI process containing the five logical backend services of Figure 1
(account + auth, restaurant + menu, order, delivery + tracking, admin + support) as routers."""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import logging as applog
from .bootstrap import create_demo_users
from .config import get_settings
from .db import close_pool, open_pool
from .routers import admin, auth, courier, health, orders, restaurant, restaurants

log = logging.getLogger("hatch")


@asynccontextmanager
async def lifespan(_: FastAPI):
    get_settings()  # fail fast if a secret file is missing
    open_pool()
    create_demo_users()
    log.info("backend started")
    yield
    close_pool()


app = FastAPI(
    title="Hatch backend",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)
app.add_middleware(applog.RequestLogMiddleware)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    # 400 per PRD. The submitted values ("input") are left out so passwords never echo back.
    errors = [
        {"field": ".".join(str(p) for p in e.get("loc", ())[1:]) or None, "message": e.get("msg", "Invalid value")}
        for e in exc.errors()
    ]
    return JSONResponse({"detail": "Some fields are not valid", "errors": errors}, status_code=400)


@app.exception_handler(StarletteHTTPException)
async def http_error(_: Request, exc: StarletteHTTPException):
    return JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=getattr(exc, "headers", None))


@app.exception_handler(Exception)
async def unexpected_error(_: Request, exc: Exception):
    log.error("unhandled error", exc_info=exc)
    return JSONResponse({"detail": "Something went wrong on our side"}, status_code=500)


for module in (health, auth, restaurants, orders, courier, restaurant, admin):
    app.include_router(module.router)


if __name__ == "__main__":
    import uvicorn

    applog.configure()
    uvicorn.run(
        app,
        host="0.0.0.0",
        port=8000,
        log_config=applog.LOG_CONFIG,
        access_log=False,
        proxy_headers=True,
        forwarded_allow_ips="*",
        server_header=False,
    )
