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
from app.models import PlayRecord, User, LoginSession, Song, Chart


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
        session.add(Song(id="test", title="Test", composer="Test", bpm=120, duration_ms=10000))
        session.flush()
        session.add(Chart(id="test-normal-v1", song_id="test", instrument="violin", difficulty="normal", version=1, total_notes=10, file_path="scores/test.json"))
        session.commit()
        yield session


def make_record(user_id, **changes):
    data = dict(
        user_id=user_id, play_id=uuid4(), chart_id="test-normal-v1",
        score=81_000, max_combo=7,
        perfect_count=6, great_count=2, good_count=1, wrong_count=1,
        miss_count=0, remaining_gauge=76, is_cleared=True,
        progress=100.0,
        judgments=["PERFECT"] * 5 + ["GREAT", "GOOD", "WRONG", "PERFECT", "GREAT"],
        best_snapshot={"is_new_best": True, "is_new_instrument_best": True,
                       "previous_best_score": None, "previous_instrument_best_score": None},
    )
    return PlayRecord(**{**data, **changes})


def add_user(db, token="hash-a"):
    user = User(nickname=uuid4().hex[:12])
    db.add(LoginSession(user=user, token_hash=token))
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
    assert {"ix_history", "ix_records_chart"} <= {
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
    assert len(record.judgments) == 10
    assert record.best_snapshot["is_new_best"]
    assert record.played_at.utcoffset().total_seconds() == 0
    record.score = 82_727
    record.perfect_count += 1
    record.judgments = [*record.judgments, "PERFECT"]
    db.commit()
    assert record.accuracy == Decimal("82.727")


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
    {"chart_id": "unknown"}, {"extra_hits": -1}, {"score": -1},
    {"score": 100001}, {"remaining_gauge": 0},
    {"remaining_gauge": 101}, {"is_cleared": False}, {"progress": None},
    {"max_combo": 11}, {"miss_count": -1},
])
def test_reject_invalid_record(db, invalid):
    db.add(make_record(add_user(db).id, **invalid))
    with pytest.raises(IntegrityError):
        db.flush()


def test_migrate_existing_record(database):
    import json

    engine, config = database
    command.downgrade(config, "0001")
    user_id = uuid4()
    with engine.begin() as conn:
        conn.exec_driver_sql("INSERT INTO users (id,nickname,token_hash,created_at) VALUES (?,?,?,CURRENT_TIMESTAMP)", (user_id.hex,"legacy","hash"))
    with engine.begin() as conn:
        conn.exec_driver_sql("""
            INSERT INTO play_records (
                id, user_id, play_id, chart_id, instrument, difficulty, score,
                max_combo, perfect_count, great_count, good_count, wrong_count,
                miss_count, extra_hits, remaining_gauge, is_cleared, progress,
                played_at, judgments, best_snapshot
            ) VALUES (?, ?, ?, 'legacy', 'violin', 'easy', 76667,
                      3, 1, 1, 1, 0, 0, 1, 73, 1, 100, CURRENT_TIMESTAMP, ?, '{}')
        """, (uuid4().hex, user_id.hex, uuid4().hex,
              json.dumps(["GOOD", "EXTRA", "GREAT", "PERFECT"])))
    command.upgrade(config, "0002")
    assert "extra_hits" not in {c["name"] for c in inspect(engine).get_columns("play_records")}
    with engine.connect() as conn:
        record = conn.exec_driver_sql("SELECT user_id, judgments, score FROM play_records").one()
        assert record.user_id == user_id.hex
        assert json.loads(record.judgments) == ["GOOD", "GREAT", "PERFECT"]
        assert record.score == 230
    # The chart's note count is unknown, so 0003 must not guess a new score.
    with pytest.raises(ValueError, match="must be empty"):
        command.upgrade(config, "head")
    with engine.connect() as conn:
        assert conn.exec_driver_sql("SELECT version_num FROM alembic_version").scalar() == "0002"
        assert conn.exec_driver_sql("SELECT score, accuracy FROM play_records").one() == (230, 76.67)
    command.downgrade(config, "0001")
    with engine.connect() as conn:
        assert conn.exec_driver_sql("SELECT score, extra_hits FROM play_records").one() == (76667, 0)


def test_upgrade_0004_preserves_legacy_and_fails_closed(database, monkeypatch, tmp_path):
    import json
    engine, config = database
    command.downgrade(config, "0003")
    user_id, other_id, record_id, play_id = (uuid4().hex for _ in range(4))
    with engine.begin() as conn:
        for uid, token in [(user_id, "legacy1"), (other_id, "legacy2")]:
            conn.exec_driver_sql("INSERT INTO users (id,nickname,token_hash,created_at) VALUES (?,?,?,?)",
                                 (uid,"Same",token,"2027-01-01 00:00:00"))
        conn.exec_driver_sql("""
            INSERT INTO play_records (id,user_id,play_id,chart_id,instrument,difficulty,score,max_combo,
            perfect_count,great_count,good_count,wrong_count,miss_count,remaining_gauge,is_cleared,progress,
            played_at,judgments,best_snapshot)
            VALUES (?,?,?,'legacy','violin','normal',100000,2,2,0,0,0,0,72,1,100,
                    '2027-01-01 00:00:00','["PERFECT","PERFECT"]','{}')
        """, (record_id,user_id,play_id))
    monkeypatch.delenv("CHART_CATALOG_PATH", raising=False)
    with pytest.raises(ValueError, match="requires registered metadata"):
        command.upgrade(config, "head")
    with engine.connect() as conn:
        assert conn.exec_driver_sql("SELECT version_num FROM alembic_version").scalar() == "0003"
        assert conn.exec_driver_sql("SELECT score FROM play_records").scalar() == 100000
    path = tmp_path / "catalog.json"
    song = dict(id="test",title="Test",composer="Test",bpm=120,duration_ms=10000)
    chart = dict(id="legacy",song_id="test",instrument="violin",difficulty="normal",version=1,total_notes=3,file_path="scores/test.json")
    path.write_text(json.dumps({"songs":[song],"charts":[chart]}))
    monkeypatch.setenv("CHART_CATALOG_PATH",str(path))
    with pytest.raises(ValueError, match="note count mismatch"):
        command.upgrade(config, "head")
    path.write_text(json.dumps({"songs":[song],"charts":[chart | {"total_notes":2}]}))
    command.upgrade(config, "head")
    command.check(config)
    with engine.connect() as conn:
        assert set(conn.exec_driver_sql("SELECT nickname FROM users").scalars()) == {"Same","Same_2"}
        assert dict(conn.exec_driver_sql("SELECT user_id,token_hash FROM sessions").all()) == {user_id:"legacy1",other_id:"legacy2"}
        assert conn.exec_driver_sql("SELECT id,user_id,play_id,score,accuracy,extra_hits FROM play_records").one() == (record_id,user_id,play_id,100000,100,0)
        assert conn.exec_driver_sql("SELECT best_record_id,best_score,best_combo,is_max_combo,is_perfect_play FROM best_records").one() == (record_id,100000,2,0,0)
        assert conn.exec_driver_sql("PRAGMA foreign_key_check").all() == []
    with pytest.raises(ValueError, match="would lose"):
        command.downgrade(config, "0003")


def test_register_shipped_catalog_and_save_new_instrument(database):
    from app.services.catalog import load_manifest, register_manifest

    engine, _ = database
    manifest = load_manifest(BACKEND_ROOT / "app/data/catalog.json")
    with Session(engine) as session:
        register_manifest(session, manifest)
        register_manifest(session, manifest)  # every container start repeats this
        session.commit()
        assert {c.instrument for c in session.scalars(select(Chart))} == {"violin", "flute", "timpani", "percussion"}


def test_0005_keeps_existing_records(database):
    from app.models import BestRecord

    engine, config = database
    command.downgrade(config, "0004")
    with Session(engine) as session:
        session.add(Song(id="test", title="Test", composer="Test", bpm=120, duration_ms=10000))
        session.flush()
        session.add(Chart(id="test-normal-v1", song_id="test", instrument="violin", difficulty="normal",
                          version=1, total_notes=10, file_path="scores/test.json"))
        user = add_user(session)
        record = make_record(user.id)
        session.add(record)
        session.flush()
        session.add(BestRecord(user_id=user.id, song_id="test", instrument="violin", difficulty="normal",
                               best_record_id=record.id, best_score=record.score, best_combo=7,
                               is_max_combo=False, is_perfect_play=False))
        session.commit()

    def dump():
        with engine.connect() as conn:
            rows = {t: conn.exec_driver_sql(f"SELECT * FROM {t}").all()
                    for t in ("users", "charts", "play_records", "best_records")}
            return rows, {i["name"] for t in ("charts", "play_records", "best_records")
                          for i in inspect(conn).get_indexes(t)}

    before = dump()
    command.upgrade(config, "head")
    command.check(config)
    assert dump() == before
    command.downgrade(config, "0004")
    assert dump() == before
