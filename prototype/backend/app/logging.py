"""JSON logging to stdout: one line per request (method, path, status, duration_ms, user_id).
Request bodies, headers, query strings and tokens are never logged."""
import json
import logging
import sys
import time
from datetime import datetime, timezone

_RESERVED = set(vars(logging.LogRecord("", 0, "", 0, "", None, None))) | {"message", "asctime", "color_message"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        out = {
            "ts": datetime.fromtimestamp(record.created, timezone.utc).isoformat(timespec="milliseconds"),
            "level": record.levelname.lower(),
            "logger": record.name,
            "msg": record.getMessage(),
        }
        for key, value in vars(record).items():
            if key not in _RESERVED and not key.startswith("_"):
                out[key] = value
        if record.exc_info:
            out["exc"] = self.formatException(record.exc_info)
        return json.dumps(out, default=str)


LOG_CONFIG = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"json": {"()": JsonFormatter}},
    "handlers": {"stdout": {"class": "logging.StreamHandler", "formatter": "json", "stream": "ext://sys.stdout"}},
    "root": {"handlers": ["stdout"], "level": "INFO"},
    "loggers": {
        "uvicorn": {"level": "INFO", "handlers": [], "propagate": True},
        "uvicorn.error": {"level": "INFO", "handlers": [], "propagate": True},
        "uvicorn.access": {"level": "WARNING", "handlers": [], "propagate": False},
        "psycopg": {"level": "WARNING"},
    },
}

request_log = logging.getLogger("hatch.request")


class RequestLogMiddleware:
    """Pure ASGI middleware. Handlers record the signed-in user id in scope["state"]["user_id"]."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        start = time.perf_counter()
        status = {"code": 500}

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                status["code"] = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        finally:
            path = scope.get("path", "")
            client = (scope.get("client") or ("", 0))[0]
            # Container healthchecks hit /health from loopback every few seconds; keep them out of the log.
            if not (path == "/health" and client in ("127.0.0.1", "::1") and status["code"] == 200):
                request_log.info(
                    "request",
                    extra={
                        "method": scope.get("method"),
                        "path": path,
                        "status": status["code"],
                        "duration_ms": round((time.perf_counter() - start) * 1000, 1),
                        "user_id": scope.get("state", {}).get("user_id"),
                    },
                )


def configure() -> None:
    import logging.config

    logging.config.dictConfig(LOG_CONFIG)
    sys.excepthook = lambda *exc: logging.getLogger("hatch").critical("uncaught", exc_info=exc)
