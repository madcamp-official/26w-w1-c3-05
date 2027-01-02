from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, delete
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.constants import Difficulty, Instrument
from app.db.base import Base
from app.db.database import build_engine, get_db
from app.main import create_app
from app.models import Song, Chart
from app.services.catalog import register_manifest, load_manifest

URL = "/api/records"
ME = URL + "/me"
BEST = ME + "/best"


def auth(client):
    result = client.post("/api/users", json={"nickname": uuid4().hex[:12]})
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
    app.state.test_engine = engine
    with Session(engine) as db:
        db.add(Song(id="test", title="Test", composer="Test", bpm=120, duration_ms=10000))
        db.flush()
        db.add_all(Chart(id=f"{i.value}-{d.value}", song_id="test", instrument=i.value, difficulty=d.value, version=1, total_notes=10, file_path="scores/test.json") for i in Instrument for d in Difficulty)
        db.commit()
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
    assert r["score"] == 50_000 and r["accuracy"] == 50 and r["grade"] == "F"
    assert r["final_gauge"] == 70 and r["max_combo"] == 10 and r["result"] == "CLEAR"
    assert r["counts"] == dict(GOOD=10, PERFECT=0, GREAT=0, WRONG=0, MISS=0)
    assert r["played_at"].endswith("Z") and r["play_id"] == body["play_id"]
    assert "user_id" not in r and "judgments" not in r
    assert saved["is_new_best"] and saved["is_new_instrument_best"]
    assert saved["previous_best_score"] is saved["previous_instrument_best_score"] is None
    second = save(client, play())
    assert second["previous_instrument_best_score"] == second["previous_best_score"] == 50_000
    # Replays retain the original snapshot even after the best changes.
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
    over = save(client, play(judgments=["MISS"] + ["EXTRA"] * 30))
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
    later = save(client, play(judgments=["MISS"] + ["EXTRA"] * 30))
    assert later["previous_best_score"] == later["previous_instrument_best_score"] == 100_000
    assert client.get(BEST, params=query).json()["best"] == top["record"]
    query["instrument"] = "violin"
    assert client.get(BEST, params=query).json()["best"] == other["record"]


def test_paging(client):
    assert client.get(ME).json() == dict(items=[], page=1, size=20, total=0)
    a = save(client, play())["record"]
    save(client, play("violin"))
    save(client, play(difficulty="hard"))
    b = save(client, play(judgments=["MISS"] + ["EXTRA"] * 30))["record"]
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
    with Session(client.app.state.test_engine) as db:
        db.execute(delete(Chart))
        db.commit()
    res = client.post(URL, json=play())
    assert res.status_code == 422 and res.json()["error"]["code"] == "INVALID_CHART"
    assert client.get(ME).json()["total"] == 0


def test_same_score_higher_combo_and_configured_catalog(client, tmp_path):
    import json

    path = tmp_path / "metadata.json"
    path.write_text(json.dumps({"songs":[dict(id="test", title="Test", composer="Test", bpm=120, duration_ms=10000)], "charts":[
        dict(id=key, song_id="test", instrument="piano", difficulty="normal", version=version, total_notes=count, file_path=f"scores/{key}.json")
        for key, count, version in [("short", 5, 2), ("long", 10, 3)]
    ]}))
    with Session(client.app.state.test_engine) as db:
        register_manifest(db, load_manifest(path))
        db.commit()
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

def test_guest_upgrade_login_logout_and_records(client):
    from app.models import User, LoginSession
    from sqlalchemy import select
    previous = client.get("/api/users/me").json()["user"]
    saved = save(client, play())
    old = client.headers["authorization"]
    signup = dict(nickname="회원", login_id="member_1", password="sample-password")
    result = client.post("/api/auth/signup", json=signup)
    assert result.status_code == 201, result.text
    data = result.json()
    assert data["user"]["user_id"] == previous["user_id"]
    assert data["user"]["account_type"] == "MEMBER"
    assert client.get("/api/users/me", headers={"Authorization": old}).status_code == 401
    client.headers["authorization"] = "Bearer " + data["access_token"]
    assert client.get(ME).json()["items"] == [saved["record"]]
    assert client.get(ME+"/bests").json()["items"][0]["is_perfect_play"]
    with Session(client.app.state.test_engine) as db:
        user = db.scalar(select(User).where(User.login_id == "member_1"))
        assert user.password_hash.startswith("$argon2id$")
        sessions = db.scalars(select(LoginSession).where(LoginSession.user_id == user.id)).all()
        assert len(sessions) == 1 and sessions[0].expires_at is not None
        assert sessions[0].token_hash != data["access_token"]
    assert client.post("/api/auth/login", json={"login_id":"member_1","password":"bad-password"}).status_code == 401
    login = client.post("/api/auth/login", json={"login_id":"member_1","password":signup["password"]})
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]
    assert token != data["access_token"]
    client.headers["authorization"] = "Bearer " + token
    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/users/me").status_code == 401
    # Logout revoked only this session, not another device.
    assert client.get("/api/users/me", headers={"Authorization": "Bearer "+data["access_token"]}).status_code == 200


def test_signup_conflicts_expired_session_and_nickname(client):
    from datetime import timedelta
    from app.db.base import utc_now
    from app.models import LoginSession
    from sqlalchemy import select
    client.headers.pop("authorization")
    data = dict(nickname="Member", login_id="member_2", password="sample-password")
    res = client.post("/api/auth/signup", json=data)
    assert res.status_code == 201, res.text
    assert client.post("/api/users", json={"nickname":"member"}).status_code == 409
    assert client.post("/api/auth/signup", json=data | {"nickname":"Other"}).status_code == 409
    assert client.post("/api/auth/signup", json=data | {"login_id":"UPPER"}).status_code == 422
    with Session(client.app.state.test_engine) as db:
        session = db.scalar(select(LoginSession).where(LoginSession.expires_at.is_not(None)))
        session.created_at = utc_now() - timedelta(days=31)
        session.expires_at = utc_now() - timedelta(days=1)
        db.commit()
    assert client.get("/api/users/me", headers={"Authorization":"Bearer "+res.json()["access_token"]}).status_code == 401


def test_extra_hits_and_independent_best(client):
    top = save(client, play(judgments=["PERFECT"]*8 + ["WRONG", "PERFECT"]))
    assert top["record"]["score"] == 90000
    longer = save(client, play(judgments=["GOOD"]*10))
    assert longer["my_best"]["best_score"] == 90000
    assert longer["my_best"]["best_combo"] == 10
    assert longer["my_best"]["best_record_id"] == top["record"]["record_id"]
    assert longer["my_best"]["is_max_combo"] and not longer["my_best"]["is_perfect_play"]
    other = save(client, play(judgments=["EXTRA"]+["PERFECT"]*10))
    assert other["record"]["extra_hits"] == 1
    assert other["record"]["score"] == 100000 and other["record"]["max_combo"] == 10
    assert not other["record"]["is_max_combo"] and not other["record"]["is_perfect_play"]
    assert not other["my_best"]["is_perfect_play"]
    assert save(client, play())["my_best"]["is_perfect_play"]
    assert client.get(ME+"/bests", params={"song_id":"absent"}).json() == {"items":[]}
    over = save(client, play(judgments=["EXTRA"]*35))
    assert over["record"]["result"] == "GAME_OVER" and over["record"]["score"] == 0
    assert over["record"]["extra_hits"] == 35


def test_catalog_latest_and_immutable(client, tmp_path):
    import json
    path = tmp_path / "catalog.json"
    song = dict(id="test", title="Test", composer="Test", bpm=120, duration_ms=10000)
    chart = dict(id="piano-normal-v2", song_id="test", instrument="piano", difficulty="normal",
                 version=2, total_notes=11, file_path="scores/test-v2.json")
    path.write_text(json.dumps({"songs":[song], "charts":[chart]}))
    with Session(client.app.state.test_engine) as db:
        register_manifest(db, load_manifest(path))
        register_manifest(db, load_manifest(path))
        db.commit()
    result = client.get("/api/songs")
    assert result.status_code == 200
    piano_normal = [c for c in result.json()["items"][0]["charts"] if c["instrument"]=="piano" and c["difficulty"]=="normal"]
    assert len(piano_normal)==1 and piano_normal[0]["chart_id"]=="piano-normal-v2"
    path.write_text(json.dumps({"songs":[song], "charts":[chart | {"total_notes":12}]}))
    with Session(client.app.state.test_engine) as db:
        with pytest.raises(ValueError, match="cannot change"):
            register_manifest(db, load_manifest(path))


def test_song_filters_default_to_all_songs(client):
    with Session(client.app.state.test_engine) as db:
        db.add(Song(id="another-song", title="Test", composer="Test", bpm=120, duration_ms=10000))
        db.flush()
        db.add(Chart(id="another-piano-normal", song_id="another-song", instrument="piano",
                     difficulty="normal", version=1, total_notes=10, file_path="scores/test.json"))
        db.commit()

    client.headers.pop("Authorization", None)
    member = client.post("/api/auth/signup", json={"nickname": "회원", "login_id": "member_1", "password": "test-password"}).json()
    client.headers["Authorization"] = "Bearer " + member["access_token"]
    original = save(client, play(judgment="GREAT"))["record"]
    another = save(client, play(chart_id="another-piano-normal"))["record"]
    assert original["song_id"] == "test" and another["song_id"] == "another-song"
    assert client.get(ME).json()["total"] == 2
    assert client.get(ME, params={"song_id": "test"}).json()["items"] == [original]
    assert len(client.get(ME + "/bests").json()["items"]) == 2
    assert len(client.get(ME + "/bests", params={"song_id": "test"}).json()["items"]) == 1
    query = {"difficulty": "normal"}
    assert client.get(BEST, params=query).json()["best"] == another
    assert client.get(BEST, params=query | {"song_id": "test"}).json()["best"] == original
    assert client.get("/api/leaderboard", params=query).json()["items"][0]["score"] == 100000
    assert client.get("/api/leaderboard", params=query | {"song_id": "test"}).json()["items"][0]["score"] == 80000
    assert client.get(BEST, params=query | {"song_id": "unknown"}).json() == {"best": None}
    assert client.get("/api/leaderboard", params=query | {"song_id": "unknown"}).json()["items"] == []
