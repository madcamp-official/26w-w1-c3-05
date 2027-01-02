from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BestRecord, PlayRecord
from app.schemas.record import BestRecordPublic, BestRecordsResponse


def achievements(row: PlayRecord) -> tuple[bool, bool]:
    if row.best_snapshot.get("legacy_extra_unknown"):
        return False, False
    mc = bool(row.is_cleared and row.wrong_count == row.miss_count == row.extra_hits == 0)
    return mc, bool(mc and row.great_count == row.good_count == 0)


def get_group(db: Session, row: PlayRecord) -> BestRecord | None:
    return db.scalar(select(BestRecord).where(
        BestRecord.user_id == row.user_id, BestRecord.song_id == row.chart.song_id,
        BestRecord.instrument == row.chart.instrument, BestRecord.difficulty == row.chart.difficulty))


def update_group(db: Session, row: PlayRecord) -> BestRecord | None:
    """Called in the same writer transaction as the new play."""
    best = get_group(db, row)
    if not row.is_cleared:
        return best
    mc, pp = achievements(row)
    if best is None:
        best = BestRecord(user_id=row.user_id, song_id=row.chart.song_id,
                          instrument=row.chart.instrument, difficulty=row.chart.difficulty,
                          best_record_id=row.id, best_score=row.score, best_combo=row.max_combo,
                          is_max_combo=mc, is_perfect_play=pp, updated_at=row.played_at)
        db.add(best)
    else:
        winner = best.record
        # Best score's play can differ from the all-time maximum combo.
        new_winner_key = (-row.score, -row.max_combo, row.played_at, row.id)
        old_winner_key = (-winner.score, -winner.max_combo, winner.played_at, winner.id)
        changed = False
        if new_winner_key < old_winner_key:
            best.record = row
            best.best_score = row.score
            changed = True
        if row.max_combo > best.best_combo:
            best.best_combo = row.max_combo
            changed = True
        if mc and not best.is_max_combo:
            best.is_max_combo = True
            changed = True
        if pp and not best.is_perfect_play:
            best.is_perfect_play = True
            changed = True
        if changed:
            best.updated_at = row.played_at
    db.flush()
    return best


def list_bests(db: Session, user_id: UUID, song_id: str | None = None) -> BestRecordsResponse:
    query = select(BestRecord).where(BestRecord.user_id == user_id)
    if song_id is not None:
        query = query.where(BestRecord.song_id == song_id)
    rows = db.scalars(query.order_by(BestRecord.song_id, BestRecord.instrument, BestRecord.difficulty)).all()
    return BestRecordsResponse(items=[BestRecordPublic.model_validate(row) for row in rows])
