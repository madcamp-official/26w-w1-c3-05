import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import Settings
from app.main import create_app


pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def client():
    config = Settings(_env_file=None)
    transport = ASGITransport(app=create_app(config))
    async with AsyncClient(transport=transport, base_url="http://test") as test_client:
        yield test_client


async def test_health(client):
    response = await client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


async def test_swagger(client):
    docs = await client.get("/api/docs")
    assert docs.status_code == 200 and "SwaggerUIBundle" in docs.text
    assert "/api/openapi.json" in docs.text
    redoc = await client.get("/api/redoc")
    assert redoc.status_code == 200 and "/api/openapi.json" in redoc.text
    assert (await client.get("/api/docs/oauth2-redirect")).status_code == 200
    response = await client.get("/api/openapi.json")
    assert response.status_code == 200
    schema = response.json()
    assert "get" in schema["paths"]["/api/health"]
    assert schema["components"]["securitySchemes"]["HTTPBearer"]["scheme"] == "bearer"
    assert schema["paths"]["/api/users/me"]["get"]["security"] == [{"HTTPBearer": []}]
    assert "security" not in schema["paths"]["/api/users"]["post"]
    assert "security" not in schema["paths"]["/api/health"]["get"]
    assert "security" not in schema["paths"]["/api/auth/login"]["post"]
    assert schema["paths"]["/api/auth/logout"]["post"]["security"] == [{"HTTPBearer": []}]
    signup_security = schema["paths"]["/api/auth/signup"]["post"]["security"]
    assert {} in signup_security and {"HTTPBearer": []} in signup_security
    assert schema["info"]["version"] == "2.0.0"
    assert "/api/songs" in schema["paths"]
    assert "/api/records/me/bests" in schema["paths"]
    assert (await client.get("/docs")).status_code == 404
    assert (await client.get("/openapi.json")).status_code == 404


@pytest.mark.parametrize("host", ["localhost", "127.0.0.1"])
async def test_vite_preflight(client, host):
    origin = f"http://{host}:5173"
    response = await client.options("/api/health", headers={
        "Origin": origin,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization,content-type",
    })
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin


async def test_other_origin(client):
    response = await client.get("/api/health", headers={"Origin": "https://other.example"})
    assert "access-control-allow-origin" not in response.headers


async def test_settings_override(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", '["http://localhost:5174"]')
    assert Settings().cors_origins == ["http://localhost:5174"]
