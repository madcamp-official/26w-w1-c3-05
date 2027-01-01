from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON, Boolean, CheckConstraint, Computed, ForeignKey, Index, Numeric, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, UTCDateTime, utc_now

if TYPE_CHECKING:
    from app.models.user import User


JUDGED = "(perfect_count + great_count + good_count + wrong_count + miss_count)"
POINTS = "perfect_count * 100 + great_count * 80 + good_count * 50"


class PlayRecord(Base):
    __tablename__ = "play_records"
    __table_args__ = (
        UniqueConstraint("user_id", "play_id", name="uq_user_play"),
        CheckConstraint("difficulty IN ('easy','normal','hard')", name="ck_difficulty"),
        CheckConstraint(
            "instrument IN ('flute','violin','piano','marimba')", name="ck_instrument"
        ),
        CheckConstraint("length(chart_id) > 0", name="ck_chart"),
        CheckConstraint(f"score = {POINTS} AND {JUDGED} > 0", name="ck_score"),
        CheckConstraint(
            "perfect_count >= 0 AND great_count >= 0 AND good_count >= 0 "
            "AND wrong_count >= 0 AND miss_count >= 0",
            name="ck_counts",
        ),
        CheckConstraint(
            "max_combo BETWEEN 0 AND perfect_count + great_count + good_count",
            name="ck_combo",
        ),
        CheckConstraint(
            "(is_cleared = 1 AND remaining_gauge BETWEEN 1 AND 100 "
            "AND progress IS NOT NULL AND progress = 100) OR "
            "(is_cleared = 0 AND remaining_gauge = 0 "
            "AND (progress IS NULL OR progress BETWEEN 0 AND 100))",
            name="ck_outcome",
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    play_id: Mapped[UUID]
    chart_id: Mapped[str]
    instrument: Mapped[str]
    difficulty: Mapped[str]
    score: Mapped[int]
    accuracy: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), Computed(f"round(score * 1.0 / {JUDGED}, 2)")
    )
    max_combo: Mapped[int]
    perfect_count: Mapped[int]
    great_count: Mapped[int]
    good_count: Mapped[int]
    wrong_count: Mapped[int]
    miss_count: Mapped[int]
    remaining_gauge: Mapped[int]
    is_cleared: Mapped[bool] = mapped_column(Boolean(create_constraint=True, name="ck_clear"))
    progress: Mapped[float | None]
    played_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utc_now)
    judgments: Mapped[list[str]] = mapped_column(JSON)
    best_snapshot: Mapped[dict] = mapped_column(JSON)
    user: Mapped["User"] = relationship(back_populates="records")


Index("ix_history", PlayRecord.user_id, PlayRecord.played_at.desc(), PlayRecord.id)
for name, keys in (
    ("ix_rank", [PlayRecord.difficulty, PlayRecord.is_cleared]),
    ("ix_instrument_rank", [PlayRecord.difficulty, PlayRecord.is_cleared, PlayRecord.instrument]),
):
    Index(name, *keys, PlayRecord.score.desc(), PlayRecord.max_combo.desc(),
          PlayRecord.played_at, PlayRecord.id)
