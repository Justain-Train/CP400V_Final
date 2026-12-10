"""PostgreSQL connection pool (psycopg 3). Connects to db:5432 as the least-privilege app_user."""
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from .config import get_settings

_pool: ConnectionPool | None = None


def open_pool() -> ConnectionPool:
    global _pool
    s = get_settings()
    _pool = ConnectionPool(
        conninfo="",
        kwargs={
            "host": s.db_host,
            "port": s.db_port,
            "dbname": s.db_name,
            "user": s.db_user,
            "password": s.db_password,
            "application_name": "hatch-backend",
            "connect_timeout": 5,
            "row_factory": dict_row,
        },
        min_size=1,
        max_size=10,
        timeout=5,
        open=False,
        name="hatch",
    )
    # wait=False: the API starts even if the database is briefly unavailable; /health reports it
    _pool.open(wait=False)
    return _pool


def close_pool() -> None:
    if _pool is not None:
        _pool.close()


def get_pool() -> ConnectionPool:
    if _pool is None:
        raise RuntimeError("database pool is not open")
    return _pool


def get_conn():
    """FastAPI dependency: one pooled connection per request. The transaction commits when the
    request handler returns normally and rolls back if it raises."""
    with get_pool().connection() as conn:
        yield conn
