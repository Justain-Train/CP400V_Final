"""Helpers for tests/smoke_test.py: result table, Docker Compose wrapper, API client, secret handling.

Standard library plus `requests` only. Works on Windows (docker is called through subprocess with an
argument list, never through a shell). Secret values are only ever compared, never printed.
"""
from __future__ import annotations

import json
import re
import socket
import subprocess
import time
import traceback
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any, Callable

import requests

# --------------------------------------------------------------------------------------------------
# Results
# --------------------------------------------------------------------------------------------------

PASS, FAIL, SKIP = "PASS", "FAIL", "SKIP"


class CheckFailed(Exception):
    """Raised inside a check to fail it with a short, secret-free reason."""


def ensure(condition: bool, reason: str) -> None:
    if not condition:
        raise CheckFailed(reason)


@dataclass
class Result:
    key: str
    title: str
    status: str
    detail: str
    seconds: float


@dataclass
class Runner:
    redact: Callable[[str], str]
    verbose: bool = False
    results: list[Result] = field(default_factory=list)

    def run(self, key: str, title: str, fn: Callable[[], str | None]) -> bool:
        start = time.perf_counter()
        try:
            detail = fn() or ""
            status = PASS
        except CheckFailed as exc:
            status, detail = FAIL, str(exc)
        except requests.RequestException as exc:
            status, detail = FAIL, f"HTTP error: {type(exc).__name__}: {exc}"
        except Exception as exc:  # a bug in the check or an unexpected response shape
            status, detail = FAIL, f"{type(exc).__name__}: {exc}"
            if self.verbose:
                traceback.print_exc()
        res = Result(key, title, status, self.redact(detail), time.perf_counter() - start)
        self.results.append(res)
        print(f"  [{res.status}] {key} {title} ({res.seconds:.1f}s)" + (f": {res.detail}" if res.detail else ""),
              flush=True)
        return status == PASS

    def skip(self, key: str, title: str, reason: str) -> None:
        res = Result(key, title, SKIP, reason, 0.0)
        self.results.append(res)
        print(f"  [SKIP] {key} {title}: {reason}", flush=True)

    def table(self) -> str:
        w_key = max([len("#")] + [len(r.key) for r in self.results])
        w_title = max([len("Check")] + [len(r.title) for r in self.results])
        lines = [
            f"{'#'.ljust(w_key)}  {'Check'.ljust(w_title)}  Result  Detail",
            f"{'-' * w_key}  {'-' * w_title}  ------  ------",
        ]
        for r in self.results:
            detail = r.detail if len(r.detail) <= 140 else r.detail[:137] + "..."
            lines.append(f"{r.key.ljust(w_key)}  {r.title.ljust(w_title)}  {r.status.ljust(6)}  {detail}")
        return "\n".join(lines)

    @property
    def failed(self) -> list[Result]:
        return [r for r in self.results if r.status == FAIL]

    @property
    def skipped(self) -> list[Result]:
        return [r for r in self.results if r.status == SKIP]


# --------------------------------------------------------------------------------------------------
# .env and secrets
# --------------------------------------------------------------------------------------------------


def read_env_file(path: Path) -> dict[str, str]:
    """Minimal KEY=VALUE parser (comments, blank lines, optional quotes). Values are never printed."""
    values: dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[len("export "):]
        key, _, value = line.partition("=")
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
            value = value[1:-1]
        values[key.strip()] = value
    return values


class SecretBox:
    """Holds every secret value the run knows about, so output and logs can be redacted or scanned."""

    MIN_LEN = 6  # shorter values would match by accident

    def __init__(self) -> None:
        self._named: dict[str, str] = {}

    def add(self, name: str, value: str | None) -> None:
        if value and len(value) >= self.MIN_LEN:
            self._named[name] = value

    def items(self) -> list[tuple[str, str]]:
        return list(self._named.items())

    def redact(self, text: str) -> str:
        for name, value in self._named.items():
            if value in text:
                text = text.replace(value, f"<{name}>")
        return text


def half_up(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


# --------------------------------------------------------------------------------------------------
# Docker Compose
# --------------------------------------------------------------------------------------------------


@dataclass
class CmdResult:
    code: int
    out: str
    err: str


class Compose:
    def __init__(self, project_dir: Path, timeout: int = 180) -> None:
        self.project_dir = project_dir
        self.timeout = timeout

    def run(self, *args: str, timeout: int | None = None) -> CmdResult:
        cmd = ["docker", "compose", *args]
        try:
            proc = subprocess.run(
                cmd,
                cwd=self.project_dir,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout or self.timeout,
            )
        except FileNotFoundError:
            raise CheckFailed("'docker' was not found on PATH (is Docker Desktop installed and running?)") from None
        except subprocess.TimeoutExpired:
            raise CheckFailed(f"'docker compose {' '.join(args)}' timed out") from None
        return CmdResult(proc.returncode, proc.stdout, proc.stderr)

    def must(self, *args: str, timeout: int | None = None) -> str:
        res = self.run(*args, timeout=timeout)
        if res.code != 0:
            tail = (res.err or res.out).strip().splitlines()[-3:]
            raise CheckFailed(f"'docker compose {' '.join(args)}' exited {res.code}: {' | '.join(tail)}")
        return res.out

    def ps(self) -> list[dict[str, Any]]:
        """`docker compose ps -a --format json`. Newer Compose prints one object per line, older a JSON array."""
        out = self.must("ps", "-a", "--format", "json").strip()
        if not out:
            return []
        if out.startswith("["):
            return json.loads(out)
        return [json.loads(line) for line in out.splitlines() if line.strip()]

    def config(self) -> dict[str, Any]:
        """Resolved Compose model. Contains interpolated .env values, so it is never printed."""
        return json.loads(self.must("config", "--format", "json"))

    def logs(self, service: str) -> list[str]:
        out = self.must("logs", "--no-color", "--no-log-prefix", service, timeout=60)
        return [line for line in out.splitlines() if line.strip()]

    def wait_healthy(self, services: tuple[str, ...], timeout: float) -> dict[str, str]:
        """Polls `ps` until every service is running and healthy. Returns {service: "state/health"}."""
        deadline = time.monotonic() + timeout
        last: dict[str, str] = {}
        while True:
            rows = {row.get("Service"): row for row in self.ps()}
            last = {s: f"{rows[s].get('State', '?')}/{rows[s].get('Health') or 'no-health'}" if s in rows else "missing"
                    for s in services}
            if all(v == "running/healthy" for v in last.values()):
                return last
            if time.monotonic() > deadline:
                raise CheckFailed(f"not healthy after {timeout:.0f}s: {last}")
            time.sleep(3)


def port_open(host: str, port: int, timeout: float = 2.0) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


# --------------------------------------------------------------------------------------------------
# API client
# --------------------------------------------------------------------------------------------------


class Api:
    def __init__(self, base_url: str, secrets: SecretBox, timeout: float = 15.0) -> None:
        self.base = base_url.rstrip("/")
        self.secrets = secrets
        self.timeout = timeout
        self.http = requests.Session()
        self.http.headers["User-Agent"] = "hatch-smoke-test"

    def request(self, method: str, path: str, token: str | None = None, *, json_body: Any = None,
                headers: dict[str, str] | None = None) -> requests.Response:
        hdrs = dict(headers or {})
        if token:
            hdrs["Authorization"] = f"Bearer {token}"
        return self.http.request(method, self.base + path, json=json_body, headers=hdrs, timeout=self.timeout)

    def get(self, path: str, token: str | None = None, **kw: Any) -> requests.Response:
        return self.request("GET", path, token, **kw)

    def post(self, path: str, token: str | None = None, **kw: Any) -> requests.Response:
        return self.request("POST", path, token, **kw)

    @staticmethod
    def body(resp: requests.Response) -> Any:
        try:
            return resp.json()
        except ValueError:
            return None

    def expect(self, resp: requests.Response, status: int, what: str) -> Any:
        if resp.status_code != status:
            detail = self.body(resp)
            if isinstance(detail, dict):
                detail = detail.get("detail", detail)
            raise CheckFailed(f"{what}: expected HTTP {status}, got {resp.status_code} ({str(detail)[:160]})")
        return self.body(resp)

    def login(self, email: str, password: str) -> dict[str, Any]:
        """Returns the login body. The token is registered as a secret so it is redacted and scanned for."""
        resp = self.post("/api/auth/login", json_body={"email": email, "password": password})
        data = self.expect(resp, 200, f"login as {email}")
        token = data.get("access_token") if isinstance(data, dict) else None
        ensure(bool(token), f"login as {email}: no access_token in response")
        self.secrets.add(f"token:{email}", token)
        return data

    def wait_health(self, timeout: float) -> None:
        deadline = time.monotonic() + timeout
        last = "no response"
        while time.monotonic() < deadline:
            try:
                resp = self.get("/api/health")
                if resp.status_code == 200 and self.body(resp) == {"status": "ok", "db": "ok"}:
                    return
                last = f"HTTP {resp.status_code}"
            except requests.RequestException as exc:
                last = type(exc).__name__
            time.sleep(2)
        raise CheckFailed(f"/api/health not ok after {timeout:.0f}s (last: {last})")


# --------------------------------------------------------------------------------------------------
# Secret scan of prototype/
# --------------------------------------------------------------------------------------------------

# High-signal patterns only; generic "password = ..." rules are too noisy for Compose files.
SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("private key block", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----")),
    ("bcrypt hash", re.compile(r"\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}")),
    ("JWT", re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}")),
    ("Anthropic API key", re.compile(r"\bsk-ant-[A-Za-z0-9_-]{20,}")),
    ("OpenAI-style API key", re.compile(r"\bsk-[A-Za-z0-9]{32,}")),
    ("AWS access key id", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("GitHub token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}")),
    ("Postgres URL with password", re.compile(r"postgres(?:ql)?://[^:/\s]+:[^@/\s]{6,}@")),
]

SCAN_SKIP_DIRS = {"secrets", ".git", "__pycache__", ".venv", "venv"}
SCAN_BUILD_DIRS = {"node_modules", "dist"}  # gitignored build output; included only with --scan-build-output
SCAN_SKIP_FILES = {".env"}
MAX_SCAN_BYTES = 5 * 1024 * 1024


def iter_scan_files(root: Path, include_build: bool):
    skip_dirs = SCAN_SKIP_DIRS | (set() if include_build else SCAN_BUILD_DIRS)
    stack = [root]
    while stack:
        current = stack.pop()
        for entry in sorted(current.iterdir()):
            if entry.is_dir():
                if entry.name not in skip_dirs and not entry.is_symlink():
                    stack.append(entry)
            elif entry.is_file() and entry.name not in SCAN_SKIP_FILES:
                yield entry


def scan_for_secrets(root: Path, secrets: SecretBox, include_build: bool) -> tuple[int, list[str]]:
    """Returns (files scanned, findings). Findings name the file and the kind of secret, never the value."""
    scanned, findings = 0, []
    values = secrets.items()
    for path in iter_scan_files(root, include_build):
        try:
            if path.stat().st_size > MAX_SCAN_BYTES:
                continue
            data = path.read_bytes()
        except OSError:
            continue
        if b"\x00" in data[:8192]:
            continue  # binary (fonts, images)
        text = data.decode("utf-8", errors="replace")
        scanned += 1
        rel = path.relative_to(root).as_posix()
        for name, value in values:
            if value in text:
                findings.append(f"{rel}: contains the value of {name}")
        for name, pattern in SECRET_PATTERNS:
            if pattern.search(text):
                findings.append(f"{rel}: looks like a {name}")
    return scanned, findings
