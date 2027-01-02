"""Normalize accounts, sessions, catalog and per-song best records.

Revision 0004 intentionally uses frozen SQLite DDL. Never import live ORM models here.
"""
from uuid import uuid4
import json

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

V2_DDL = ['CREATE TABLE songs (\n'
 '\tid VARCHAR(100) NOT NULL, \n'
 '\ttitle VARCHAR NOT NULL, \n'
 '\tcomposer VARCHAR NOT NULL, \n'
 '\tbpm INTEGER NOT NULL, \n'
 '\tduration_ms INTEGER NOT NULL, \n'
 '\tPRIMARY KEY (id), \n'
 '\tCONSTRAINT ck_song_text CHECK (length(id) > 0 AND length(title) > 0 AND length(composer) > 0), \n'
 '\tCONSTRAINT ck_song_length CHECK (bpm > 0 AND duration_ms > 0)\n'
 ')',
 'CREATE TABLE users (\n'
 '\tid CHAR(32) NOT NULL, \n'
 '\taccount_type VARCHAR(6) NOT NULL, \n'
 '\tnickname VARCHAR(12) COLLATE "NOCASE" NOT NULL, \n'
 '\tlogin_id VARCHAR(20), \n'
 '\tpassword_hash VARCHAR, \n'
 '\tcreated_at DATETIME NOT NULL, \n'
 '\tPRIMARY KEY (id), \n'
 '\tCONSTRAINT ck_nickname_length CHECK (length(nickname) BETWEEN 2 AND 12), \n'
 "\tCONSTRAINT ck_account_type CHECK ((account_type = 'GUEST' AND login_id IS NULL AND password_hash IS "
 "NULL) OR (account_type = 'MEMBER' AND login_id IS NOT NULL AND password_hash IS NOT NULL AND "
 'length(login_id) BETWEEN 4 AND 20 AND login_id = lower(login_id) AND length(password_hash) > 0)), \n'
 '\tUNIQUE (nickname), \n'
 '\tUNIQUE (login_id)\n'
 ')',
 'CREATE TABLE charts (\n'
 '\tid VARCHAR(100) NOT NULL, \n'
 '\tsong_id VARCHAR(100) NOT NULL, \n'
 '\tinstrument VARCHAR NOT NULL, \n'
 '\tdifficulty VARCHAR NOT NULL, \n'
 '\tversion INTEGER NOT NULL, \n'
 '\ttotal_notes INTEGER NOT NULL, \n'
 '\tfile_path VARCHAR NOT NULL, \n'
 '\tPRIMARY KEY (id), \n'
 '\tCONSTRAINT uq_chart_version UNIQUE (song_id, instrument, difficulty, version), \n'
 "\tCONSTRAINT ck_chart_instrument CHECK (instrument IN ('flute','violin','piano','marimba')), \n"
 "\tCONSTRAINT ck_chart_difficulty CHECK (difficulty IN ('easy','normal','hard')), \n"
 '\tCONSTRAINT ck_chart_numbers CHECK (version > 0 AND total_notes > 0), \n'
 '\tCONSTRAINT ck_chart_text CHECK (length(id) > 0 AND length(file_path) > 0), \n'
 '\tFOREIGN KEY(song_id) REFERENCES songs (id) ON DELETE RESTRICT\n'
 ')',
 'CREATE INDEX ix_charts_song ON charts (song_id)',
 'CREATE TABLE sessions (\n'
 '\tid CHAR(32) NOT NULL, \n'
 '\tuser_id CHAR(32) NOT NULL, \n'
 '\ttoken_hash VARCHAR NOT NULL, \n'
 '\tcreated_at DATETIME NOT NULL, \n'
 '\texpires_at DATETIME, \n'
 '\tPRIMARY KEY (id), \n'
 '\tCONSTRAINT ck_session_token CHECK (length(token_hash) > 0), \n'
 '\tCONSTRAINT ck_session_expiry CHECK (expires_at IS NULL OR expires_at > created_at), \n'
 '\tFOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, \n'
 '\tUNIQUE (token_hash)\n'
 ')',
 'CREATE INDEX ix_sessions_user ON sessions (user_id)',
 'CREATE TABLE play_records (\n'
 '\tid CHAR(32) NOT NULL, \n'
 '\tuser_id CHAR(32) NOT NULL, \n'
 '\tplay_id CHAR(32) NOT NULL, \n'
 '\tchart_id VARCHAR(100) NOT NULL, \n'
 '\tscore INTEGER NOT NULL, \n'
 '\taccuracy NUMERIC(6, 3) NOT NULL GENERATED ALWAYS AS (score / 1000.0), \n'
 '\tmax_combo INTEGER NOT NULL, \n'
 '\tperfect_count INTEGER NOT NULL, \n'
 '\tgreat_count INTEGER NOT NULL, \n'
 '\tgood_count INTEGER NOT NULL, \n'
 '\twrong_count INTEGER NOT NULL, \n'
 '\tmiss_count INTEGER NOT NULL, \n'
 '\textra_hits INTEGER NOT NULL, \n'
 '\tremaining_gauge INTEGER NOT NULL, \n'
 '\tis_cleared BOOLEAN NOT NULL, \n'
 '\tprogress FLOAT, \n'
 '\tplayed_at DATETIME NOT NULL, \n'
 '\tjudgments JSON NOT NULL, \n'
 '\tbest_snapshot JSON NOT NULL, \n'
 '\tPRIMARY KEY (id), \n'
 '\tCONSTRAINT uq_user_play UNIQUE (user_id, play_id), \n'
 '\tCONSTRAINT ck_chart CHECK (length(chart_id) > 0), \n'
 '\tCONSTRAINT ck_score CHECK (score BETWEEN 0 AND 100000 AND ((perfect_count + great_count + good_count '
 '+ wrong_count + miss_count) > 0 OR (is_cleared = 0 AND extra_hits > 0 AND score = 0))), \n'
 '\tCONSTRAINT ck_counts CHECK (perfect_count >= 0 AND great_count >= 0 AND good_count >= 0 AND '
 'wrong_count >= 0 AND miss_count >= 0 AND extra_hits >= 0), \n'
 '\tCONSTRAINT ck_combo CHECK (max_combo BETWEEN 0 AND perfect_count + great_count + good_count), \n'
 '\tCONSTRAINT ck_outcome CHECK ((is_cleared = 1 AND remaining_gauge BETWEEN 1 AND 100 AND progress IS '
 'NOT NULL AND progress = 100) OR (is_cleared = 0 AND remaining_gauge = 0 AND (progress IS NULL OR '
 'progress BETWEEN 0 AND 100))), \n'
 '\tFOREIGN KEY(user_id) REFERENCES users (id) ON DELETE RESTRICT, \n'
 '\tFOREIGN KEY(chart_id) REFERENCES charts (id) ON DELETE RESTRICT, \n'
 '\tCONSTRAINT ck_clear CHECK (is_cleared IN (0, 1))\n'
 ')',
 'CREATE INDEX ix_history ON play_records (user_id, played_at DESC, id)',
 'CREATE INDEX ix_records_chart ON play_records (chart_id)',
 'CREATE TABLE best_records (\n'
 '\tid CHAR(32) NOT NULL, \n'
 '\tuser_id CHAR(32) NOT NULL, \n'
 '\tsong_id VARCHAR(100) NOT NULL, \n'
 '\tinstrument VARCHAR NOT NULL, \n'
 '\tdifficulty VARCHAR NOT NULL, \n'
 '\tbest_record_id CHAR(32) NOT NULL, \n'
 '\tbest_score INTEGER NOT NULL, \n'
 '\tbest_combo INTEGER NOT NULL, \n'
 '\tis_max_combo BOOLEAN NOT NULL, \n'
 '\tis_perfect_play BOOLEAN NOT NULL, \n'
 '\tupdated_at DATETIME NOT NULL, \n'
 '\tPRIMARY KEY (id), \n'
 '\tCONSTRAINT uq_best_group UNIQUE (user_id, song_id, instrument, difficulty), \n'
 "\tCONSTRAINT ck_best_instrument CHECK (instrument IN ('flute','violin','piano','marimba')), \n"
 "\tCONSTRAINT ck_best_difficulty CHECK (difficulty IN ('easy','normal','hard')), \n"
 '\tCONSTRAINT ck_best_values CHECK (best_score BETWEEN 0 AND 100000 AND best_combo >= 0), \n'
 '\tCONSTRAINT ck_best_achievement CHECK (is_perfect_play = 0 OR is_max_combo = 1), \n'
 '\tFOREIGN KEY(user_id) REFERENCES users (id) ON DELETE RESTRICT, \n'
 '\tFOREIGN KEY(song_id) REFERENCES songs (id) ON DELETE RESTRICT, \n'
 '\tUNIQUE (best_record_id), \n'
 '\tFOREIGN KEY(best_record_id) REFERENCES play_records (id) ON DELETE RESTRICT, \n'
 '\tCONSTRAINT ck_best_mc CHECK (is_max_combo IN (0, 1)), \n'
 '\tCONSTRAINT ck_best_pp CHECK (is_perfect_play IN (0, 1))\n'
 ')',
 'CREATE INDEX ix_best_rank ON best_records (difficulty, song_id, instrument, best_score)']

V3_DDL = ['CREATE TABLE users (\n'
 '\tid CHAR(32) NOT NULL, \n'
 '\tnickname VARCHAR(12) NOT NULL, \n'
 '\ttoken_hash VARCHAR NOT NULL, \n'
 '\tcreated_at DATETIME NOT NULL, \n'
 '\tPRIMARY KEY (id), \n'
 '\tCONSTRAINT ck_nickname_length CHECK (length(nickname) BETWEEN 2 AND 12), \n'
 '\tCONSTRAINT ck_token_hash CHECK (length(token_hash) > 0), \n'
 '\tUNIQUE (token_hash)\n'
 ')',
 'CREATE TABLE "play_records" (\n'
 '\tid CHAR(32) NOT NULL, \n'
 '\tuser_id CHAR(32) NOT NULL, \n'
 '\tplay_id CHAR(32) NOT NULL, \n'
 '\tchart_id VARCHAR NOT NULL, \n'
 '\tinstrument VARCHAR NOT NULL, \n'
 '\tdifficulty VARCHAR NOT NULL, \n'
 '\tscore INTEGER NOT NULL, \n'
 '\tmax_combo INTEGER NOT NULL, \n'
 '\tperfect_count INTEGER NOT NULL, \n'
 '\tgreat_count INTEGER NOT NULL, \n'
 '\tgood_count INTEGER NOT NULL, \n'
 '\twrong_count INTEGER NOT NULL, \n'
 '\tmiss_count INTEGER NOT NULL, \n'
 '\tremaining_gauge INTEGER NOT NULL, \n'
 '\tis_cleared BOOLEAN NOT NULL, \n'
 '\tprogress FLOAT, \n'
 '\tplayed_at DATETIME NOT NULL, \n'
 '\tjudgments JSON NOT NULL, \n'
 '\tbest_snapshot JSON NOT NULL, accuracy NUMERIC(6, 3) NOT NULL GENERATED ALWAYS AS (score / 1000.0) '
 'VIRTUAL, \n'
 '\tPRIMARY KEY (id), \n'
 '\tCONSTRAINT ck_outcome CHECK ((is_cleared = 1 AND remaining_gauge BETWEEN 1 AND 100 AND progress IS '
 'NOT NULL AND progress = 100) OR (is_cleared = 0 AND remaining_gauge = 0 AND (progress IS NULL OR '
 'progress BETWEEN 0 AND 100))), \n'
 '\tCONSTRAINT ck_counts CHECK (perfect_count >= 0 AND great_count >= 0 AND good_count >= 0 AND '
 'wrong_count >= 0 AND miss_count >= 0), \n'
 '\tCONSTRAINT ck_chart CHECK (length(chart_id) > 0), \n'
 "\tCONSTRAINT ck_difficulty CHECK (difficulty IN ('easy','normal','hard')), \n"
 '\tCONSTRAINT ck_clear CHECK (is_cleared IN (0, 1)), \n'
 "\tCONSTRAINT ck_instrument CHECK (instrument IN ('flute','violin','piano','marimba')), \n"
 '\tCONSTRAINT uq_user_play UNIQUE (user_id, play_id), \n'
 '\tCONSTRAINT ck_combo CHECK (max_combo BETWEEN 0 AND perfect_count + great_count + good_count), \n'
 '\tCONSTRAINT ck_score CHECK (score BETWEEN 0 AND 100000 AND (perfect_count + great_count + good_count '
 '+ wrong_count + miss_count) > 0), \n'
 '\tFOREIGN KEY(user_id) REFERENCES users (id) ON DELETE RESTRICT\n'
 ')',
 'CREATE INDEX ix_history ON play_records (user_id, played_at, id)',
 'CREATE INDEX ix_instrument_rank ON play_records (difficulty, is_cleared, instrument, score, '
 'max_combo, played_at, id)',
 'CREATE INDEX ix_rank ON play_records (difficulty, is_cleared, score, max_combo, played_at, id)']


def insert(conn, table, data):
    columns = ", ".join(data)
    placeholders = ", ".join("?" for _ in data)
    conn.exec_driver_sql(f"INSERT INTO {table} ({columns}) VALUES ({placeholders})", tuple(data.values()))


def manifest():
    # Frozen v2 migration accepts a trusted local metadata manifest only.
    # No invented legacy song/title/counts, and no implicit reset of production data.
    from app.core.config import BACKEND_ROOT, Settings
    from app.schemas.catalog import CatalogManifest
    path = Settings().chart_catalog_path
    if path is None:
        return [], []
    entries = CatalogManifest.model_validate_json((BACKEND_ROOT / path).read_bytes())
    return ([s.model_dump(mode="json") for s in entries.songs],
            [c.model_dump(mode="json") for c in entries.charts])


def deduplicate(users):
    reserved = {row["nickname"].lower() for row in users}
    used = set()
    for row in users:
        name = row["nickname"]
        if name.lower() in used:
            count = 2
            while True:
                suffix = "_" + str(count)
                candidate = name[:12 - len(suffix)] + suffix
                if candidate.lower() not in reserved and candidate.lower() not in used:
                    name = candidate
                    break
                count += 1
        used.add(name.lower())
        yield {**row, "nickname": name}


def upgrade():
    conn = op.get_bind()
    # Explicitly acquire a SQLite write transaction before making schema changes.
    conn.exec_driver_sql("UPDATE users SET nickname = nickname WHERE 0")
    users = [dict(r) for r in conn.exec_driver_sql(
        "SELECT id, nickname, token_hash, created_at FROM users ORDER BY created_at, id").mappings()]
    records = [dict(r) for r in conn.exec_driver_sql(
        "SELECT * FROM play_records ORDER BY played_at, id").mappings()]
    songs, charts = manifest()
    by_id = {c["id"]: c for c in charts}
    for record in records:
        chart = by_id.get(record["chart_id"])
        if chart is None or (chart["instrument"], chart["difficulty"]) != (record["instrument"], record["difficulty"]):
            raise ValueError(f"0004 requires registered metadata for existing chart {record['chart_id']}")
        judged = sum(record[k + "_count"] for k in ("perfect", "great", "good", "wrong", "miss"))
        if judged > chart["total_notes"] or (record["is_cleared"] and judged != chart["total_notes"]):
            raise ValueError(f"0004 chart note count mismatch: {record['chart_id']}")
        weight = 100 * record["perfect_count"] + 80 * record["great_count"] + 50 * record["good_count"]
        full = chart["total_notes"] * 100
        if record["score"] != (200000 * weight + full) // (2 * full):
            raise ValueError(f"0004 chart score mismatch: {record['chart_id']}")
    # Remove children first; foreign keys remain enabled throughout.
    conn.exec_driver_sql("DROP TABLE play_records")
    conn.exec_driver_sql("DROP TABLE users")
    for statement in V2_DDL:
        conn.exec_driver_sql(statement)
    for row in deduplicate(users):
        insert(conn, "users", {k: row[k] for k in ("id", "nickname", "created_at")} | {"account_type": "GUEST"})
        insert(conn, "sessions", {"id": uuid4().hex, "user_id": row["id"], "token_hash": row["token_hash"],
                                  "created_at": row["created_at"], "expires_at": None})
    for song in songs:
        insert(conn, "songs", song)
    for chart in charts:
        insert(conn, "charts", chart)
    best = {}
    originals = {record["id"]: record for record in records}
    for old in records:
        record = {k: v for k, v in old.items() if k not in ("accuracy", "instrument", "difficulty")}
        record["extra_hits"] = 0
        record["best_snapshot"] = json.dumps({**json.loads(record["best_snapshot"]), "legacy_extra_unknown": True})
        insert(conn, "play_records", record)
        if not old["is_cleared"]:
            continue
        chart = by_id[old["chart_id"]]
        key = (old["user_id"], chart["song_id"], chart["instrument"], chart["difficulty"])
        row = best.get(key)
        # Legacy v1.3/v1.4 data did not capture EXTRA; don't award unverifiable medals.
        if row is None:
            row = {"id": uuid4().hex, "user_id": key[0], "song_id": key[1], "instrument": key[2],
                   "difficulty": key[3], "best_record_id": old["id"], "best_score": old["score"],
                   "best_combo": old["max_combo"], "is_max_combo": False, "is_perfect_play": False,
                   "updated_at": old["played_at"]}
            best[key] = row
        else:
            prior = originals[row["best_record_id"]]
            if (old["score"], old["max_combo"]) > (prior["score"], prior["max_combo"]):
                row["best_record_id"], row["best_score"] = old["id"], old["score"]
                row["updated_at"] = old["played_at"]
            if old["max_combo"] > row["best_combo"]:
                row["best_combo"] = old["max_combo"]
                row["updated_at"] = old["played_at"]
    for row in best.values():
        insert(conn, "best_records", row)
    if conn.exec_driver_sql("PRAGMA foreign_key_check").fetchall():
        raise ValueError("0004 foreign key integrity check failed")


def downgrade():
    conn = op.get_bind()
    conn.exec_driver_sql("UPDATE users SET nickname = nickname WHERE 0")
    # v2 supports multiple sessions/accounts/catalog; refusing a lossy downgrade is safer.
    if (conn.exec_driver_sql("SELECT count(*) FROM play_records").scalar()
            or conn.exec_driver_sql("SELECT count(*) FROM songs").scalar()
            or conn.exec_driver_sql("SELECT count(*) FROM users WHERE account_type != 'GUEST'").scalar()
            or conn.exec_driver_sql("SELECT count(*) FROM sessions WHERE expires_at IS NOT NULL").scalar()
            or conn.exec_driver_sql("SELECT count(*) FROM users u WHERE (SELECT count(*) FROM sessions s WHERE s.user_id=u.id) != 1").scalar()):
        raise ValueError("0004 downgrade would lose v2 data; restore a pre-deploy backup instead")
    users = [dict(r) for r in conn.exec_driver_sql(
        "SELECT u.id,u.nickname,u.created_at,s.token_hash FROM users u JOIN sessions s ON s.user_id=u.id").mappings()]
    for table in ("best_records", "play_records", "sessions", "charts", "songs", "users"):
        conn.exec_driver_sql("DROP TABLE " + table)
    for statement in V3_DDL:
        conn.exec_driver_sql(statement)
    for user in users:
        insert(conn, "users", user)
