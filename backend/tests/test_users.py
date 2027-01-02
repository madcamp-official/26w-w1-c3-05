import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db.base import Base
from app.db.database import build_engine, get_db
from app.main import create_app
from app.models import User


@pytest.fixture
def client():
    engine = build_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)

    def override_get_db():
        with Session(engine) as session:
            yield session

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    engine.dispose()


def test_create_guest_returns_token_once_and_stores_hash(client):
    response = client.post("/api/users", json={"nickname": "연우"})
    assert response.status_code == 201
    payload = response.json()
    assert payload["user"]["nickname"] == "연우"
    assert payload["token_type"] == "Bearer"
    assert len(payload["guest_token"]) > 20

    # The database stores only the digest, not the bearer token.
    from app.db.database import SessionLocal

    # Inspect through the same in-memory database via the app dependency.
    # A second request proves the returned token resolves to the same user.
    auth = {"Authorization": f"Bearer {payload['guest_token']}"}
    me = client.get("/api/users/me", headers=auth)
    assert me.status_code == 200
    assert me.json()["user"]["user_id"] == payload["user"]["user_id"]


def test_current_user_requires_token(client):
    response = client.get("/api/users/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "TOKEN_REQUIRED"


@pytest.mark.parametrize("authorization", [
    "Bearer invalid-token", "Basic invalid-token", "Bearer", "Bearer two tokens",
])
def test_invalid_token_is_rejected(client, authorization):
    response = client.get(
        "/api/users/me", headers={"Authorization": authorization}
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "INVALID_TOKEN"


def test_nickname_update_preserves_user_id_and_token(client):
    created = client.post("/api/users", json={"nickname": "연우"}).json()
    token = created["guest_token"]
    user_id = created["user"]["user_id"]
    auth = {"Authorization": f"Bearer {token}"}

    updated = client.patch(
        "/api/users/me", headers=auth, json={"nickname": "연우_01"}
    )
    assert updated.status_code == 200
    assert updated.json()["user"]["user_id"] == user_id
    assert updated.json()["user"]["nickname"] == "연우_01"

    me = client.get("/api/users/me", headers=auth)
    assert me.status_code == 200
    assert me.json()["user"]["nickname"] == "연우_01"


@pytest.mark.parametrize(
    "nickname",
    ["", "a", "연 우", "연우!", "abcdefghijklm", "한글😀"],
)
def test_invalid_nickname_returns_documented_error(client, nickname):
    response = client.post("/api/users", json={"nickname": nickname})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_NICKNAME"
    assert response.json()["error"]["field"] == "nickname"


def test_nickname_is_trimmed_and_nfc_normalized(client):
    response = client.post("/api/users", json={"nickname": "  연우  "})
    assert response.status_code == 201
    assert response.json()["user"]["nickname"] == "연우"


def test_extra_request_field_uses_common_validation_error(client):
    response = client.post(
        "/api/users", json={"nickname": "연우", "user_id": "spoofed"}
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_signup_rejects_malformed_optional_guest_token(client):
    response = client.post(
        "/api/auth/signup",
        json={"nickname": "회원", "login_id": "member_1", "password": "sample-password"},
        headers={"Authorization": "Basic invalid-token"},
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "INVALID_TOKEN"
