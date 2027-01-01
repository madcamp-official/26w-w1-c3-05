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
    docs = await client.get("/docs")
    assert docs.status_code == 200 and "SwaggerUIBundle" in docs.text
    schema = (await client.get("/openapi.json")).json()
    assert "get" in schema["paths"]["/api/health"]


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
