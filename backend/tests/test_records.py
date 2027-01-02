from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.constants import Difficulty, Instrument
from app.db.base import Base
from app.db.database import build_engine, get_db
from app.main import create_app
from app.schemas.scoring import ChartMetadata
from app.services.live_scoring import ChartCatalog

URL = "/api/records"
ME = URL + "/me"
BEST = ME + "/best"


def auth(client):
    result = client.post("/api/users", json={"nickname": "테스트"})
    return {"Authorization": "Bearer " + result.json()["guest_token"]}


def play(instrument="piano", difficulty="normal", judgment="PERFECT", **kwargs):
    base = dict(play_id=str(uuid4()), mode="LIVE", instrument=instrument,
                difficulty=difficulty, chart_id=f"{instrument}-{difficulty}",
                judgments=[judgment] * 10)
    return base | kwargs


@pytest.fixture
def client(tmp_path):
    engine = build_engine(f"sqlite:///{tmp_path / 'test.db'}")
    Base.metadata.create_all(engine)

    def session():
        with Session(engine) as db:
            yield db

    app = create_app(Settings(chart_catalog_path=None))
    app.dependency_overrides[get_db] = session
    app.state.chart_catalog = ChartCatalog(
        ChartMetadata(chart_id=f"{i.value}-{d.value}", instrument=i, difficulty=d, total_notes=10)
        for i in Instrument for d in Difficulty
    )
    with TestClient(app) as http:
        http.headers.update(auth(http))
        yield http
    engine.dispose()


def save(client, body):
    res = client.post(URL, json=body)
    assert res.status_code == 201, res.text
    return res.json()


def test_record_response_and_retry(client):
    body = play(judgment="GOOD")
    saved = save(client, body)
    r = saved["record"]
    assert r["score"] == 50_000 and r["accuracy"] == 50 and r["grade"] == "D"
    assert r["final_gauge"] == 70 and r["max_combo"] == 10 and r["result"] == "CLEAR"
    assert r["counts"] == dict(GOOD=10, PERFECT=0, GREAT=0, WRONG=0, MISS=0)
    assert r["played_at"].endswith("Z") and r["play_id"] == body["play_id"]
    assert "user_id" not in r and "judgments" not in r
    assert saved["is_new_best"] and saved["is_new_instrument_best"]
    assert saved["previous_best_score"] is saved["previous_instrument_best_score"] is None
    second = save(client, play())
    assert second["previous_instrument_best_score"] == second["previous_best_score"] == 50_000
    client.app.state.chart_catalog = ChartCatalog()
    retry = client.post(URL, json=dict(reversed(list(body.items()))))
    assert retry.status_code == 200 and retry.json() == saved
    assert client.get(ME).json()["total"] == 2


def test_order_conflict_and_other_user(client):
    body = play(judgments=["GREAT", "PERFECT"] * 5)
    save(client, body)
    body["judgments"].reverse()
    conflict = client.post(URL, json=body)
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "PLAY_ID_CONFLICT"
    client.headers.update(auth(client))
    assert client.get(ME).json()["total"] == 0
    assert client.get(BEST, params={"difficulty": "normal"}).json() == {"best": None}
    assert save(client, body)["is_new_best"]


def test_game_over_and_best(client):
    query = {"difficulty": "normal"}
    over = save(client, play(judgments=["MISS"] * 7))
    assert over["record"]["result"] == "GAME_OVER"
    assert not over["is_new_best"] and not over["is_new_instrument_best"]
    assert client.get(BEST, params=query).json() == {"best": None}
    top = save(client, play())
    assert top["previous_best_score"] is None
    other = save(client, play("violin", judgment="GREAT"))
    assert not other["is_new_best"] and other["is_new_instrument_best"]
    assert other["previous_best_score"] == 100_000 and other["previous_instrument_best_score"] is None
    assert save(client, play(difficulty="hard", judgment="GOOD"))["is_new_best"]
    assert not save(client, play())["is_new_best"]
    later = save(client, play(judgments=["MISS"] * 7))
    assert later["previous_best_score"] == later["previous_instrument_best_score"] == 100_000
    assert client.get(BEST, params=query).json()["best"] == top["record"]
    query["instrument"] = "violin"
    assert client.get(BEST, params=query).json()["best"] == other["record"]


def test_paging(client):
    assert client.get(ME).json() == dict(items=[], page=1, size=20, total=0)
    a = save(client, play())["record"]
    save(client, play("violin"))
    save(client, play(difficulty="hard"))
    b = save(client, play(judgments=["MISS"] * 7))["record"]
    for page, expected in enumerate(([b], [a], []), 1):
        params = dict(instrument="piano", difficulty="normal", page=page, size=1)
        assert client.get(ME, params=params).json() == dict(
            items=expected, page=page, size=1, total=2)


@pytest.mark.parametrize("changes,code", [
    ({"mode": "PRACTICE"}, "INVALID_MODE"),
    ({"mode": "x"}, "INVALID_MODE"),
    ({"instrument": "x"}, "INVALID_INSTRUMENT"),
    ({"difficulty": "x"}, "INVALID_DIFFICULTY"),
    ({"chart_id": "absent"}, "INVALID_CHART"),
    ({"chart_id": "piano-hard"}, "INVALID_CHART"),
    ({"chart_id": "flute-normal"}, "INVALID_CHART"),
    ({"score": 100}, "VALIDATION_ERROR"),
    ({"user_id": str(uuid4())}, "VALIDATION_ERROR"),
    ({"judgments": []}, "INVALID_JUDGMENTS"),
    ({"judgments": ["EXTRA"]}, "INVALID_JUDGMENTS"),
    ({"judgments": ["MISS"] * 8}, "INVALID_JUDGMENTS"),
    ({"judgments": ["GOOD"] * 11}, "INVALID_JUDGMENTS"),
    ({"judgments": ["GOOD"]}, "INVALID_JUDGMENTS"),
])
def test_bad_play(client, changes, code):
    res = client.post(URL, json=play() | changes)
    assert res.status_code == 422 and res.json()["error"]["code"] == code
    assert client.get(ME).json()["total"] == 0


@pytest.mark.parametrize("url,code", [
    (BEST, "INVALID_DIFFICULTY"), (ME+"?difficulty=invalid", "INVALID_DIFFICULTY"),
    (ME+"?instrument=all", "INVALID_INSTRUMENT"), (ME+"?page=0", "INVALID_PAGINATION"),
    (ME+"?size=101", "INVALID_PAGINATION"), (ME+"?page=a", "INVALID_PAGINATION"),
])
def test_bad_query(client, url, code):
    res = client.get(url)
    assert res.status_code == 422 and res.json()["error"]["code"] == code


def test_auth_and_json(client):
    assert client.post(URL, content="{}").status_code == 415
    assert client.post(URL, content="{", headers={"Content-Type": "application/json"}).status_code == 400
    client.headers.pop("authorization")
    for headers in ({}, {"Authorization": "Bearer bad"}):
        assert client.post(URL, headers=headers, json=play()).status_code == 401
        assert client.get(ME, headers=headers).status_code == 401
        assert client.get(BEST+"?difficulty=normal", headers=headers).status_code == 401


def test_concurrent_retry(client):
    body = play()
    with ThreadPoolExecutor(5) as pool:
        results = list(pool.map(lambda _: client.post(URL, json=body), range(5)))
    assert sorted(r.status_code for r in results) == [200, 200, 200, 200, 201]
    assert all(r.json() == results[0].json() for r in results)
    assert client.get(ME).json()["total"] == 1


def test_concurrent_first_best(client):
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(lambda _: save(client, play()), range(4)))
    assert sum(r["is_new_best"] for r in results) == 1
    assert sum(r["previous_best_score"] is None for r in results) == 1


def test_transaction_rollback(client):
    def fail(session):
        raise RuntimeError("commit failed")

    event.listen(Session, "before_commit", fail)
    try:
        with pytest.raises(RuntimeError, match="commit failed"):
            save(client, play())
    finally:
        event.remove(Session, "before_commit", fail)
    assert client.get(ME).json()["total"] == 0


def test_unconfigured_catalog(client):
    client.app.state.chart_catalog = create_app(Settings(chart_catalog_path=None)).state.chart_catalog
    res = client.post(URL, json=play())
    assert res.status_code == 422 and res.json()["error"]["code"] == "INVALID_CHART"
    assert client.get(ME).json()["total"] == 0


def test_same_score_higher_combo_and_configured_catalog(client, tmp_path):
    import json

    path = tmp_path / "metadata.json"
    path.write_text(json.dumps([
        dict(chart_id=key, instrument="piano", difficulty="normal", total_notes=count)
        for key, count in [("short", 5), ("long", 10)]
    ]))
    client.app.state.chart_catalog = create_app(Settings(chart_catalog_path=path)).state.chart_catalog
    save(client, play(chart_id="short", judgments=["GOOD"] * 5))
    better = save(client, play(chart_id="long", judgment="GOOD"))
    assert better["record"]["score"] == better["previous_best_score"] == 50_000
    assert better["is_new_best"]
    assert client.get(BEST+"?difficulty=normal").json()["best"] == better["record"]


def test_failed_commit_does_not_publish_result(client):
    from sqlalchemy.exc import OperationalError

    def busy(session):
        raise OperationalError("", (), RuntimeError("locked"))

    event.listen(Session, "before_commit", busy)
    try:
        result = client.post(URL, json=play())
        assert result.status_code == 503
        assert result.json()["error"]["code"] == "SERVICE_UNAVAILABLE"
    finally:
        event.remove(Session, "before_commit", busy)
    assert client.get(ME).json()["total"] == 0
