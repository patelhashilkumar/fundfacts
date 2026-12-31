"""A small Cloudflare D1 client. A D1 token can reach every database in the account,
so nothing is sent until the database's name has been checked."""

import os
import re
from dataclasses import dataclass, field

import httpx

API = "https://api.cloudflare.com/client/v4/"
EXPECTED_NAME = "fundfacts"


class BudgetReached(Exception):
    """The write budget for this run is used up. Work so far is saved."""


class D1Error(Exception):
    pass


@dataclass(frozen=True)
class Result:
    rows: list[dict] = field(default_factory=list)
    rows_read: int = 0
    rows_written: int = 0


class D1:
    def __init__(self, account_id: str, database_id: str, token: str, max_writes: int = 50_000,
                 transport: httpx.BaseTransport | None = None):
        self._http = httpx.Client(base_url=API, timeout=120, transport=transport,
                                  headers={"Authorization": f"Bearer {token}"})
        self._path = f"accounts/{account_id}/d1/database/{database_id}"
        self._verified = False
        self.max_writes, self.written, self.read = max_writes, 0, 0

    @classmethod
    def from_env(cls, max_writes: int, transport: httpx.BaseTransport | None = None) -> "D1":
        names = ("CLOUDFLARE_ACCOUNT_ID", "D1_DATABASE_ID", "D1_LOADER_TOKEN")
        values = {name: os.environ.get(name, "").strip() for name in names}
        missing = [name for name in names if not values[name]]
        if missing:
            raise SystemExit(f"Missing settings: {', '.join(missing)}. See .env.example.")
        if not re.fullmatch(r"[A-Za-z0-9_-]+", values["D1_LOADER_TOKEN"]):
            raise SystemExit("D1_LOADER_TOKEN is not a Cloudflare API token. Paste only the token itself.")
        db = cls(*values.values(), max_writes=max_writes, transport=transport)
        db.verify_name()
        return db

    def _send(self, method: str, path: str, body: dict | None = None):
        response = self._http.request(method, path, json=body)
        try:
            payload = response.json()
        except ValueError:
            raise D1Error(f"D1 answered HTTP {response.status_code} without JSON") from None
        if not payload.get("success"):
            messages = "; ".join(e.get("message", "") for e in payload.get("errors") or [])
            raise D1Error(f"D1 answered HTTP {response.status_code}: {messages}")
        return payload["result"]

    def verify_name(self, expected: str = EXPECTED_NAME) -> None:
        name = self._send("GET", self._path)["name"]
        if name != expected:
            raise SystemExit(f"Refusing to run: the database is '{name}', not '{expected}'.")
        self._verified = True

    def run(self, sql: str, params=()) -> Result:
        if not self._verified:
            raise D1Error("Call verify_name() first")
        if not sql.lstrip().upper().startswith("SELECT") and self.written >= self.max_writes:
            raise BudgetReached
        result = self._send("POST", f"{self._path}/query", {"sql": sql, "params": list(params)})[0]
        meta = result["meta"]
        self.read += meta["rows_read"]
        self.written += meta["rows_written"]
        return Result(result["results"], meta["rows_read"], meta["rows_written"])
