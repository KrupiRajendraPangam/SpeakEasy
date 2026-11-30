#!/usr/bin/env python3
"""Quick smoke check against a running SpeakEasy server (default localhost:3001)."""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3001"


def get(path: str):
    with urllib.request.urlopen(BASE + path, timeout=10) as r:
        return r.status, r.read().decode("utf-8")


def post(path: str, body: dict):
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        BASE + path,
        data=data,
        headers={"content-type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        return r.status, json.loads(r.read().decode("utf-8"))


def main() -> int:
    code, html = get("/")
    assert code == 200 and "SpeakEasy" in html, "GET / failed"
    print("OK GET /")

    code, raw = get("/api/status")
    status = json.loads(raw)
    assert code == 200 and "llm" in status, "GET /api/status failed"
    print("OK GET /api/status", status)

    code, data = post(
        "/api/interpret",
        {"transcript": "teacher assignment tomorrow submit can", "lang": "en-IN", "history": []},
    )
    assert code == 200 and data.get("options"), "POST /api/interpret failed"
    print("OK POST /api/interpret", data)

    try:
        post("/api/interpret", {"transcript": "", "lang": "en-IN"})
        print("FAIL empty transcript should 400")
        return 1
    except urllib.error.HTTPError as e:
        assert e.code == 400
        print("OK empty transcript -> 400")

    print("Smoke passed against", BASE)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
