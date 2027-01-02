"""Run a disposable Compose stack and check HTTP routing and SQLite persistence."""

import json
import os
import re
from pathlib import Path
import socket
import subprocess
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]


def request(base, path, *, body=None, token=None, headers=None, status=200, method=None):
    req = Request(base + path, headers=headers or {}, method=method)
    if body is not None:
        req.data = json.dumps(body).encode()
        req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        response = urlopen(req, timeout=15)
    except HTTPError as exc:
        response = exc
    with response:
        if response.status != status:
            raise RuntimeError(f"{path}: expected {status}, got {response.status}")
        return response.read(), response.headers.get_content_type()


def check_http(base):
    health, _ = request(base, "/api/health")
    assert json.loads(health)["status"] == "ok"
    docs, mime = request(base, "/api/docs")
    assert mime == "text/html" and b"SwaggerUIBundle" in docs and b"/api/openapi.json" in docs
    redoc, mime = request(base, "/api/redoc")
    assert mime == "text/html" and b"/api/openapi.json" in redoc
    schema, mime = request(base, "/api/openapi.json")
    assert mime == "application/json"
    assert "get" in json.loads(schema)["paths"]["/api/health"]
    ranking, _ = request(base, "/api/leaderboard?difficulty=normal&size=1")
    assert json.loads(ranking)["size"] == 1
    request(base, "/api/users/me", status=401)
    request(base, "/api/not-a-route", status=404)
    home, media = request(base, "/")
    assert media == "text/html" and b'id="root"' in home
    assets = re.findall(r'(?:src|href)="(/assets/[^"]+)"', home.decode())
    assert any(path.endswith(".js") for path in assets)
    for path in assets:
        _, mime = request(base, path, method="HEAD")
        assert mime != "text/html", path
    assert request(base, "/game/rehearsal")[0] == home
    request(base, "/assets/not-found.js", status=404)
    request(base, "/scores/missing.json", status=404)
    public = ROOT / "frontend" / "public"
    for name in ("musician-man.glb", "musician-woman.glb"):
        data, mime = request(base, "/models/" + name, headers={"Range": "bytes=0-3"}, status=206)
        assert data == b"glTF" and mime == "model/gltf-binary", name
    found = set()
    for item in public.rglob("*"):
        ext = item.suffix.lower()
        if not item.is_file() or ext not in {".json", ".mp3", ".ogg", ".wav", ".m4a", ".flac"}:
            continue
        url = "/" + quote(item.relative_to(public).as_posix())
        if ext == ".json":
            data, mime = request(base, url)
            assert mime == "application/json" and data == item.read_bytes(), url
            found.add("JSON")
        else:
            _, mime = request(base, url, method="HEAD")
            assert mime.startswith("audio/"), url
            found.add("audio")
    for kind in {"JSON", "audio"} - found:
        print(f"SKIP {kind}: no matching files in frontend/public")
    print("PASS SPA, static files, GLB ranges, API paths and query parameters")


def register(base):
    data, _ = request(base, "/api/users", body={"nickname": "볼륨테스트"}, status=201)
    return json.loads(data)


def verify_guest(base, guest):
    data, _ = request(base, "/api/users/me", token=guest["guest_token"])
    assert json.loads(data)["user"]["user_id"] == guest["user"]["user_id"]


def main():
    if not __debug__:
        raise RuntimeError("Run without Python optimization to enable assertions")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    project = "orchestra-test-" + uuid4().hex[:12]

    def compose(*args, capture=False, check=True):
        return subprocess.run(
            ["docker", "compose", "-f", "compose.yaml", "-p", project, *args],
            env={**os.environ, "ORCHESTRA_PORT": str(port)}, cwd=ROOT,
            check=check, text=True, stdout=subprocess.PIPE if capture else None,
        ).stdout

    compose("config", "-q")
    try:
        compose("up", "-d", "--build", "--wait", "--wait-timeout", "120")
        compose("exec", "-T", "nginx", "nginx", "-t")
        check_http(base)
        guest = register(base)
        verify_guest(base, guest)
        before = compose("ps", "-q", "backend", capture=True).strip()
        compose("up", "-d", "--force-recreate", "--wait", "--wait-timeout", "120")
        after = compose("ps", "-q", "backend", capture=True).strip()
        assert before and after and before != after
        verify_guest(base, guest)
        print("PASS SQLite persisted after container recreation")
    except Exception:
        compose("logs", "--tail", "60", check=False)
        raise
    finally:
        # The random project owns its own test volume, separate from the dev stack.
        compose("down", "--volumes", check=False)


if __name__ == "__main__":
    main()
