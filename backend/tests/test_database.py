from decimal import Decimal
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import BACKEND_ROOT
from app.db.database import build_engine
from app.models import PlayRecord, User


@pytest.fixture
def database(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'test.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    # Run Alembic against the temporary database, even if the application
    # has already imported its own engine.
    engine = build_engine(url)
    monkeypatch.setattr("app.db.database.engine", engine)
    config = Config(str(BACKEND_ROOT / "alembic.ini"))
    command.upgrade(config, "head")
    try:
        yield engine, config
    finally:
        engine.dispose()


@pytest.fixture
def db(database):
    with Session(database[0]) as session:
        yield session


def make_record(user_id, **changes):
    data = dict(
        user_id=user_id, play_id=uuid4(), chart_id="canon-normal-v1",
        instrument="violin", difficulty="normal", score=81000, max_combo=7,
        perfect_count=6, great_count=2, good_count=1, wrong_count=1,
        miss_count=0, extra_hits=2, remaining_gauge=69, is_cleared=True,
        progress=100.0,
        judgments=["PERFECT"] * 5 + ["GREAT", "GOOD", "WRONG", "EXTRA",
                                     "EXTRA", "PERFECT", "GREAT"],
        best_snapshot={"is_new_best": True, "is_new_instrument_best": True,
                       "previous_best_score": None, "previous_instrument_best_score": None},
    )
    return PlayRecord(**{**data, **changes})


def add_user(db, token="hash-a"):
    user = User(nickname="연우", token_hash=token)
    db.add(user)
    db.flush()
    return user


def test_migration_round_trip(database):
    engine, config = database
    command.check(config)
    command.downgrade(config, "base")
    assert not inspect(engine).has_table("users")
    assert not inspect(engine).has_table("play_records")
    command.upgrade(config, "head")
    assert {"ix_history", "ix_rank", "ix_instrument_rank"} <= {
        i["name"] for i in inspect(engine).get_indexes("play_records")
    }


def test_roundtrip_and_rename(db):
    user = add_user(db)
    record = make_record(user.id)
    db.add(record)
    db.commit()
    user.nickname = "단원"
    db.commit()
    assert user.records == [record]
    assert record.user.nickname == "단원"
    assert record.accuracy == Decimal("81.000")
    assert record.judgments.count("EXTRA") == record.extra_hits == 2
    assert record.best_snapshot["is_new_best"]
    assert record.played_at.utcoffset().total_seconds() == 0
    record.score = 97405
    db.commit()
    assert record.accuracy == Decimal("97.405")


def test_user_scoped_play_id(db):
    a, b = add_user(db), add_user(db, "hash-b")
    play_id = uuid4()
    db.add_all([make_record(u.id, play_id=play_id) for u in (a, b)])
    db.commit()
    db.add(make_record(a.id, play_id=play_id))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()
    assert len(db.scalars(select(PlayRecord)).all()) == 2


def test_token_unique(db):
    add_user(db)
    with pytest.raises(IntegrityError):
        add_user(db)


def test_fk(db):
    db.add(make_record(uuid4()))
    with pytest.raises(IntegrityError):
        db.flush()


def test_game_over(db):
    r = make_record(add_user(db).id, is_cleared=False, remaining_gauge=0, progress=None)
    db.add(r)
    db.commit()
    assert r.progress is None


@pytest.mark.parametrize("invalid", [
    {"difficulty": "unknown"}, {"instrument": "drum"}, {"score": -1},
    {"score": 100001}, {"extra_hits": -1}, {"remaining_gauge": 0},
    {"remaining_gauge": 101}, {"is_cleared": False}, {"progress": None},
    {"max_combo": 11}, {"miss_count": -1},
])
def test_reject_invalid_record(db, invalid):
    db.add(make_record(add_user(db).id, **invalid))
    with pytest.raises(IntegrityError):
        db.flush()
