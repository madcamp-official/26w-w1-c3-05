from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.constants import Difficulty, Instrument
from app.db.base import Base
from app.db.database import build_engine, get_db
from app.main import create_app
from app.models import PlayRecord, User, Chart, Song
from app.services.best_record_service import update_group

URL = "/api/leaderboard"
START = datetime(2027, 1, 1, tzinfo=timezone.utc)


@pytest.fixture
def engine(tmp_path):
    db = build_engine(f"sqlite:///{tmp_path / 'ranking.db'}")
    Base.metadata.create_all(db)
    try:
        yield db
    finally:
        db.dispose()


@pytest.fixture
def client(engine):
    app = create_app(Settings(chart_catalog_path=None))

    def session():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = session
    with TestClient(app) as http:
        yield http


@pytest.fixture
def record(engine):
    def insert(name, *, user_id=None, instrument="piano", difficulty="normal",
               hits=5, misses=0, combo=None, cleared=True, at=0, key=None, guest=False):
        with Session(engine) as db:
            if user_id is None:
                user = User(nickname=name) if guest else User(
                    nickname=name, account_type="MEMBER", login_id=uuid4().hex[:20], password_hash="test-hash",
                )
                db.add(user)
                db.flush()
                user_id = user.id
            if db.get(Song, "test") is None:
                db.add(Song(id="test", title="Test", composer="Test", bpm=120, duration_ms=10000))
                db.flush()
            chart_id = f"test-{instrument}-{difficulty}"
            if db.get(Chart, chart_id) is None:
                db.add(Chart(id=chart_id, song_id="test", instrument=instrument, difficulty=difficulty, version=1, total_notes=100, file_path="scores/test.json"))
                db.flush()
            row = PlayRecord(
                id=UUID(int=key) if key else uuid4(), user_id=user_id, play_id=uuid4(),
                chart_id=chart_id,
                score=hits * 100, max_combo=hits if combo is None else combo,
                perfect_count=hits, great_count=0, good_count=0,
                wrong_count=0, miss_count=misses, is_cleared=cleared,
                remaining_gauge=50 if cleared else 0, progress=100 if cleared else None,
                played_at=START + timedelta(seconds=at), best_snapshot={},
                judgments=["PERFECT"] * hits + ["MISS"] * misses,
            )
            db.add(row)
            db.flush()
            update_group(db, row)
            db.commit()
            return user_id
    return insert


def board(client, **params):
    response = client.get(URL, params={"difficulty": "normal", **params})
    assert response.status_code == 200, response.text
    return response.json()


def test_empty_and_game_over(client, record):
    empty = dict(items=[], page=1, size=20, total=0)
    assert board(client) == empty
    record("유저", hits=20, misses=10, cleared=False)
    assert board(client) == empty


def test_filter_before_deduplication(client, record):
    uid = record("연우", instrument="flute", hits=8)
    record(None, user_id=uid, instrument="violin", hits=7)
    record(None, user_id=uid, instrument="violin", hits=6)
    record(None, user_id=uid, hits=10, difficulty="hard")
    record(None, user_id=uid, hits=15, cleared=False, misses=10)
    assert board(client)["total"] == 1
    assert board(client)["items"][0]["instrument"] == "flute"
    assert board(client, instrument="violin")["items"][0]["score"] == 700
    assert board(client, difficulty="hard")["items"][0]["score"] == 1000
    assert board(client, instrument="piano")["total"] == 0
    assert board(client, difficulty="easy")["items"] == []


def test_tie_breakers_and_continuous_ranks(client, record):
    record("낮은정확도", key=5, at=4, misses=2)
    record("높은점수", key=6, at=5, hits=6, combo=3, misses=1)
    record("먼저달성", key=3, at=1)
    record("작은아이디", key=1, at=1)
    record("낮은콤보", key=2, combo=4, misses=1)
    pages = [board(client, page=p, size=2) for p in range(1, 5)]
    assert all(p["total"] == 5 for p in pages)
    assert pages[-1]["items"] == []
    rows = [item for p in pages for item in p["items"]]
    assert [r["rank"] for r in rows] == [1, 2, 3, 4, 5]
    assert [r["nickname"] for r in rows] == [
        "높은점수", "작은아이디", "먼저달성", "낮은정확도", "낮은콤보",
    ]


def test_personal_tie_and_distinct_users(client, record):
    uid = record("같은닉", combo=3, misses=1)
    record(None, user_id=uid, instrument="marimba", misses=2)
    record("다른닉", hits=4)
    rows = board(client)["items"]
    assert len(rows) == 2 and rows[0]["instrument"] == "marimba"
    assert rows[0]["played_at"].endswith("Z")
    assert set(rows[0]) == {
        "rank", "nickname", "instrument", "difficulty", "score", "accuracy",
        "max_combo", "played_at",
    }


def test_public_reflects_save_and_rename(client, engine):
    with Session(engine) as db:
        db.add(Song(id="test", title="Test", composer="Test", bpm=120, duration_ms=10000))
        db.flush()
        db.add(Chart(id="test", song_id="test", instrument="flute", difficulty="normal", version=1, total_notes=2, file_path="scores/test.json"))
        db.commit()
    member = client.post("/api/auth/signup", json={"nickname": "첫이름", "login_id": "member_1", "password": "test-password"}).json()
    headers = {"Authorization": "Bearer " + member["access_token"]}
    body = dict(play_id=str(uuid4()), chart_id="test", mode="LIVE", instrument="flute",
                difficulty="normal", judgments=["PERFECT", "GREAT"])
    assert client.post("/api/records", json=body, headers=headers).status_code == 201
    assert client.patch("/api/users/me", json={"nickname": "새이름"}, headers=headers).is_success
    item = board(client)["items"][0]
    assert (item["nickname"], item["score"], item["accuracy"]) == ("새이름", 90_000, 90)


@pytest.mark.parametrize("query,field,code", [
    ("", "difficulty", "INVALID_DIFFICULTY"),
    ("difficulty=expert", "difficulty", "INVALID_DIFFICULTY"),
    ("difficulty=hard&instrument=all", "instrument", "INVALID_INSTRUMENT"),
    ("difficulty=easy&instrument=", "instrument", "INVALID_INSTRUMENT"),
    ("difficulty=normal&page=0", "page", "INVALID_PAGINATION"),
    ("difficulty=normal&size=0", "size", "INVALID_PAGINATION"),
    ("difficulty=normal&size=101", "size", "INVALID_PAGINATION"),
    ("difficulty=normal&page=abc", "page", "INVALID_PAGINATION"),
])
def test_query_errors(client, query, field, code):
    res = client.get(URL + "?" + query)
    assert res.status_code == 422
    error = res.json()["error"]
    assert (error["code"], error["field"]) == (code, field)


def test_guest_records_do_not_appear_or_affect_ranks(client, record):
    record("게스트", guest=True, hits=100)
    record("회원1", hits=8)
    record("회원2", hits=7)
    page = board(client, size=1)
    assert page["total"] == 2
    assert [(row["rank"], row["nickname"]) for row in page["items"]] == [(1, "회원1")]
    assert board(client, size=1, page=2)["items"][0]["rank"] == 2
