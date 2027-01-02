from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.constants import Difficulty, GameResult, Instrument, Mode
from app.core.exceptions import AppException
from app.models import Chart, PlayRecord, BestRecord
from app.schemas.live_play import LivePlay
from app.schemas.record import RecordPublic, RecordsPage, SaveRecordResponse, BestRecordPublic
from app.schemas.scoring import JudgmentCounts
from app.services.live_scoring import Catalog, score_live_play
from app.services.best_record_service import achievements, update_group
from app.services.scoring_service import ScoringValidationError, grade_from_score


def public_record(row: PlayRecord) -> RecordPublic:
    mc, pp = achievements(row)
    return RecordPublic(
        record_id=row.id, play_id=row.play_id, instrument=row.chart.instrument,
        difficulty=row.chart.difficulty, song_id=row.chart.song_id, chart_id=row.chart_id,
        extra_hits=row.extra_hits, is_max_combo=mc, is_perfect_play=pp,
        result=GameResult.CLEAR if row.is_cleared else GameResult.GAME_OVER,
        score=row.score, accuracy=float(row.accuracy),
        grade=grade_from_score(row.score), max_combo=row.max_combo,
        final_gauge=row.remaining_gauge, played_at=row.played_at,
        counts=JudgmentCounts(
            PERFECT=row.perfect_count, GREAT=row.great_count, GOOD=row.good_count,
            WRONG=row.wrong_count, MISS=row.miss_count,
        ),
    )


def _filters(user_id: UUID, difficulty: Difficulty | None, instrument: Instrument | None, song_id: str | None = None):
    terms = [PlayRecord.user_id == user_id]
    if difficulty is not None:
        terms.append(Chart.difficulty == difficulty)
    if instrument is not None:
        terms.append(Chart.instrument == instrument)
    if song_id is not None:
        terms.append(Chart.song_id == song_id)
    return terms


def best_record(db: Session, user_id: UUID, difficulty: Difficulty,
                instrument: Instrument | None = None, song_id: str | None = None) -> PlayRecord | None:
    return db.scalar(
        select(PlayRecord).join(BestRecord, BestRecord.best_record_id == PlayRecord.id).join(Chart, PlayRecord.chart_id == Chart.id)
        .where(*_filters(user_id, difficulty, instrument, song_id), PlayRecord.is_cleared.is_(True))
        .order_by(PlayRecord.score.desc(), PlayRecord.max_combo.desc(),
                  PlayRecord.played_at, PlayRecord.id)
        .limit(1)
    )


def history(db: Session, user_id: UUID, difficulty: Difficulty | None,
            instrument: Instrument | None, page: int, size: int, song_id: str | None = None) -> RecordsPage:
    # Python sqlite3 legacy mode does not begin a read transaction on SELECT.
    # Keep the total and the page on the same snapshot during concurrent saves.
    conn = db.connection()
    if not conn.connection.driver_connection.in_transaction:
        conn.exec_driver_sql("BEGIN")
    terms = _filters(user_id, difficulty, instrument, song_id)
    total = db.scalar(select(func.count()).select_from(PlayRecord).join(Chart).where(*terms))
    offset = (page - 1) * size
    items = []
    if offset < total:
        rows = db.scalars(
            select(PlayRecord).join(Chart).where(*terms)
            .order_by(PlayRecord.played_at.desc(), PlayRecord.id)
            .offset(offset).limit(size)
        )
        items = [public_record(row) for row in rows]
    return RecordsPage(items=items, page=page, size=size, total=total)


def _calculate(play: LivePlay, catalog: Catalog):
    try:
        chart = catalog.get(play.chart_id)
    except ScoringValidationError:
        raise AppException(422, "INVALID_CHART", "등록되지 않은 악보입니다.", "chart_id") from None
    if (chart.instrument, chart.difficulty) != (play.instrument, play.difficulty):
        raise AppException(422, "INVALID_CHART", "악기 또는 난이도가 악보와 다릅니다.", "chart_id")
    try:
        return score_live_play(play, catalog)
    except ScoringValidationError:
        raise AppException(422, "INVALID_JUDGMENTS", "판정 배열을 확인해 주세요.", "judgments") from None


def save_record(db: Session, user_id: UUID, play: LivePlay,
                catalog: Catalog) -> tuple[SaveRecordResponse, bool]:
    if play.mode != Mode.LIVE:
        raise AppException(422, "INVALID_MODE", "실전 기록만 저장할 수 있습니다.", "mode")

    # Authentication already opened a session transaction. Reserve the SQLite
    # writer before reading either the idempotency key or the current best.
    # get_db rolls back on any error and closes read-only transactions.
    conn = db.connection()
    if not conn.connection.driver_connection.in_transaction:
        conn.exec_driver_sql("BEGIN IMMEDIATE")
    else:
        conn.exec_driver_sql("UPDATE play_records SET score = score WHERE 0")
    existing = db.scalar(select(PlayRecord).where(
        PlayRecord.user_id == user_id, PlayRecord.play_id == play.play_id,
    ))
    if existing is not None:
        if (existing.chart_id != play.chart_id or existing.chart.instrument != play.instrument
                or existing.chart.difficulty != play.difficulty or existing.judgments != play.judgments):
            raise AppException(409, "PLAY_ID_CONFLICT", "이미 사용한 공연 ID입니다.", "play_id")
        response = SaveRecordResponse(record=public_record(existing), **existing.best_snapshot)
        db.commit()
        return response, False

    result = _calculate(play, catalog)
    cleared = result.result == GameResult.CLEAR
    chart = db.get(Chart, play.chart_id)
    assert chart is not None
    previous = best_record(db, user_id, play.difficulty, song_id=chart.song_id)
    same = best_record(db, user_id, play.difficulty, play.instrument, chart.song_id)
    row = PlayRecord(
        user_id=user_id, play_id=play.play_id, chart_id=play.chart_id,
        chart=chart, extra_hits=result.extra_hits,
        score=result.score, max_combo=result.max_combo,
        remaining_gauge=result.final_gauge, is_cleared=cleared,
        progress=100.0 if cleared else None,
        judgments=[str(j) for j in play.judgments],
        perfect_count=result.counts.PERFECT, great_count=result.counts.GREAT,
        good_count=result.counts.GOOD, wrong_count=result.counts.WRONG,
        miss_count=result.counts.MISS, best_snapshot={},
    )
    db.add(row)
    db.flush()
    group = update_group(db, row)
    # Use the same ordering as GET, including the last tie-breaker.
    row.best_snapshot = {
        "is_new_best": cleared and best_record(db, user_id, play.difficulty, song_id=chart.song_id).id == row.id,
        "is_new_instrument_best": cleared and best_record(
            db, user_id, play.difficulty, play.instrument, chart.song_id).id == row.id,
        "previous_best_score": previous.score if previous else None,
        "previous_instrument_best_score": same.score if same else None,
        "my_best": BestRecordPublic.model_validate(group).model_dump(mode="json") if group else None,
    }
    response = SaveRecordResponse(record=public_record(row), **row.best_snapshot)
    db.commit()
    return response, True
