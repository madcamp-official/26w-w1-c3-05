from sqlalchemy import func, select, true
from sqlalchemy.orm import Session

from app.core.constants import Difficulty, Instrument
from app.models import BestRecord, PlayRecord, User
from app.schemas.leaderboard import LeaderboardPage, RankingItem


def _order(columns):
    return (
        columns.score.desc(), columns.max_combo.desc(),
        columns.played_at.asc(), columns.id.asc(),
    )


def get_leaderboard(
    db: Session, difficulty: Difficulty, instrument: Instrument | None,
    page: int, size: int, song_id: str | None = None,
) -> LeaderboardPage:
    filters = [BestRecord.difficulty == difficulty, PlayRecord.is_cleared.is_(True), User.account_type == "MEMBER"]
    if song_id is not None:
        filters.append(BestRecord.song_id == song_id)
    if instrument is not None:
        filters.append(BestRecord.instrument == instrument)

    # Exclude guests before selecting winners and counting ranks.
    candidates = select(
        PlayRecord.id, PlayRecord.user_id, BestRecord.instrument, BestRecord.difficulty,
        PlayRecord.score, PlayRecord.accuracy, PlayRecord.max_combo, PlayRecord.played_at,
        func.row_number().over(
            partition_by=PlayRecord.user_id, order_by=_order(PlayRecord)
        ).label("position"),
    ).join(BestRecord, BestRecord.best_record_id == PlayRecord.id).join(User, User.id == PlayRecord.user_id).where(*filters).subquery()
    winners = select(candidates).where(candidates.c.position == 1).cte("winners")

    # Read count and page in one SQLite snapshot, even for an out-of-range page.
    total = select(func.count().label("total")).select_from(winners).subquery()
    offset = min((page - 1) * size, 2**63 - 1)
    window = (
        select(
            User.nickname, winners.c.instrument, winners.c.difficulty, winners.c.score,
            winners.c.accuracy, winners.c.max_combo, winners.c.played_at, winners.c.id,
        )
        .join(User, User.id == winners.c.user_id)
        .order_by(*_order(winners.c)).offset(offset).limit(size).subquery()
    )
    query = (
        select(total.c.total, window)
        .select_from(total.outerjoin(window, true()))
        .order_by(*_order(window.c))
    )
    rows = db.execute(query).all()
    items = [
        RankingItem(
            rank=offset + index, nickname=row.nickname, instrument=row.instrument,
            difficulty=row.difficulty, score=row.score, accuracy=row.accuracy,
            max_combo=row.max_combo, played_at=row.played_at,
        )
        for index, row in enumerate(rows, 1) if row.id is not None
    ]
    return LeaderboardPage(items=items, page=page, size=size, total=rows[0].total)
