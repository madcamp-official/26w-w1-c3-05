from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.constants import Difficulty, GameResult, Instrument, Mode
from app.core.exceptions import AppException
from app.models import PlayRecord
from app.schemas.live_play import LivePlay
from app.schemas.record import RecordPublic, RecordsPage, SaveRecordResponse
from app.schemas.scoring import JudgmentCounts
from app.services.live_scoring import ChartCatalog, score_live_play
from app.services.scoring_service import ScoringValidationError, grade_from_accuracy


def public_record(row: PlayRecord) -> RecordPublic:
    return RecordPublic(
        record_id=row.id, play_id=row.play_id, instrument=row.instrument,
        difficulty=row.difficulty, chart_id=row.chart_id,
        result=GameResult.CLEAR if row.is_cleared else GameResult.GAME_OVER,
        score=row.score, accuracy=float(row.accuracy),
        grade=grade_from_accuracy(float(row.accuracy)), max_combo=row.max_combo,
        final_gauge=row.remaining_gauge, played_at=row.played_at,
        counts=JudgmentCounts(
            PERFECT=row.perfect_count, GREAT=row.great_count, GOOD=row.good_count,
            WRONG=row.wrong_count, MISS=row.miss_count,
        ),
    )


def _filters(user_id: UUID, difficulty: Difficulty | None, instrument: Instrument | None):
    terms = [PlayRecord.user_id == user_id]
    if difficulty is not None:
        terms.append(PlayRecord.difficulty == difficulty)
    if instrument is not None:
        terms.append(PlayRecord.instrument == instrument)
    return terms


def best_record(db: Session, user_id: UUID, difficulty: Difficulty,
                instrument: Instrument | None = None) -> PlayRecord | None:
    return db.scalar(
        select(PlayRecord)
        .where(*_filters(user_id, difficulty, instrument), PlayRecord.is_cleared.is_(True))
        .order_by(PlayRecord.score.desc(), PlayRecord.accuracy.desc(),
                  PlayRecord.played_at, PlayRecord.id)
        .limit(1)
    )


def history(db: Session, user_id: UUID, difficulty: Difficulty | None,
            instrument: Instrument | None, page: int, size: int) -> RecordsPage:
    # Python sqlite3 legacy mode does not begin a read transaction on SELECT.
    # Keep the total and the page on the same snapshot during concurrent saves.
    conn = db.connection()
    if not conn.connection.driver_connection.in_transaction:
        conn.exec_driver_sql("BEGIN")
    terms = _filters(user_id, difficulty, instrument)
    total = db.scalar(select(func.count()).select_from(PlayRecord).where(*terms))
    offset = (page - 1) * size
    items = []
    if offset < total:
        rows = db.scalars(
            select(PlayRecord).where(*terms)
            .order_by(PlayRecord.played_at.desc(), PlayRecord.id)
            .offset(offset).limit(size)
        )
        items = [public_record(row) for row in rows]
    return RecordsPage(items=items, page=page, size=size, total=total)


def _calculate(play: LivePlay, catalog: ChartCatalog):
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
                catalog: ChartCatalog) -> tuple[SaveRecordResponse, bool]:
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
        if (existing.chart_id != play.chart_id or existing.instrument != play.instrument
                or existing.difficulty != play.difficulty or existing.judgments != play.judgments):
            raise AppException(409, "PLAY_ID_CONFLICT", "이미 사용한 공연 ID입니다.", "play_id")
        response = SaveRecordResponse(record=public_record(existing), **existing.best_snapshot)
        db.commit()
        return response, False

    result = _calculate(play, catalog)
    cleared = result.result == GameResult.CLEAR
    previous = best_record(db, user_id, play.difficulty)
    same = best_record(db, user_id, play.difficulty, play.instrument)
    row = PlayRecord(
        user_id=user_id, play_id=play.play_id, chart_id=play.chart_id,
        instrument=play.instrument, difficulty=play.difficulty,
        score=result.score, max_combo=result.max_combo,
        remaining_gauge=result.final_gauge, is_cleared=cleared,
        progress=100.0 if cleared else None,
        judgments=[j.value for j in play.judgments],
        perfect_count=result.counts.PERFECT, great_count=result.counts.GREAT,
        good_count=result.counts.GOOD, wrong_count=result.counts.WRONG,
        miss_count=result.counts.MISS, best_snapshot={},
    )
    db.add(row)
    db.flush()
    # Use the same ordering as GET, including the last tie-breaker.
    row.best_snapshot = {
        "is_new_best": cleared and best_record(db, user_id, play.difficulty).id == row.id,
        "is_new_instrument_best": cleared and best_record(
            db, user_id, play.difficulty, play.instrument).id == row.id,
        "previous_best_score": previous.score if previous else None,
        "previous_instrument_best_score": same.score if same else None,
    }
    response = SaveRecordResponse(record=public_record(row), **row.best_snapshot)
    db.commit()
    return response, True
