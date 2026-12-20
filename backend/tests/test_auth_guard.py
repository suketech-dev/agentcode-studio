import base64

from fastapi.testclient import TestClient

from app import config
from app.main import app
from app.security.auth_guard import is_request_authorized


def _basic_header(username: str, password: str) -> str:
    raw = f"{username}:{password}".encode("utf-8")
    return f"Basic {base64.b64encode(raw).decode('ascii')}"


def test_auth_guard_unit_cases():
    assert is_request_authorized(None, "") is True
    assert is_request_authorized(None, "secret-token") is False
    assert is_request_authorized("Bearer wrong", "secret-token") is False
    assert is_request_authorized("Bearer secret-token", "secret-token") is True
    assert is_request_authorized(_basic_header("admin", "secret-token"), "secret-token") is True
    assert is_request_authorized(_basic_header("other", "secret-token"), "secret-token") is False
    assert is_request_authorized(_basic_header("admin", "wrong"), "secret-token") is False
    assert is_request_authorized("Basic !!!not-base64!!!", "secret-token") is False
    assert is_request_authorized("Basic " + base64.b64encode(b"no-colon").decode("ascii"), "secret-token") is False


def test_auth_disabled_allows_local_access(monkeypatch):
    monkeypatch.setattr(config, "APP_ACCESS_TOKEN", "")
    client = TestClient(app)

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["auth_enabled"] is False

    projects = client.get("/api/projects")
    assert projects.status_code == 200


def test_auth_enabled_blocks_unauthenticated_and_allows_valid(monkeypatch):
    monkeypatch.setattr(config, "APP_ACCESS_TOKEN", "s3cr3t-t0k3n")
    monkeypatch.setattr(config, "APP_AUTH_USERNAME", "admin")
    client = TestClient(app)

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["auth_enabled"] is True

    unauth = client.get("/api/projects")
    assert unauth.status_code == 401
    assert "Basic" in unauth.headers.get("www-authenticate", "")
    assert unauth.headers.get("x-content-type-options") == "nosniff"

    bad_bearer = client.get("/api/projects", headers={"Authorization": "Bearer nope"})
    assert bad_bearer.status_code == 401

    ok_bearer = client.get("/api/projects", headers={"Authorization": "Bearer s3cr3t-t0k3n"})
    assert ok_bearer.status_code == 200

    ok_basic = client.get("/api/projects", headers={"Authorization": _basic_header("admin", "s3cr3t-t0k3n")})
    assert ok_basic.status_code == 200

    bad_basic = client.get("/api/projects", headers={"Authorization": _basic_header("admin", "wrong")})
    assert bad_basic.status_code == 401
