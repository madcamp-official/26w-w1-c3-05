from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, UTCDateTime, utc_now
from app.models.play_record import PlayRecord
from app.models.catalog import Song


class BestRecord(Base):
    __tablename__ = "best_records"
    __table_args__ = (
        UniqueConstraint("user_id", "song_id", "instrument", "difficulty", name="uq_best_group"),
        CheckConstraint("instrument IN ('flute','violin','piano','marimba','timpani','percussion')", name="ck_best_instrument"),
        CheckConstraint("difficulty IN ('easy','normal','hard')", name="ck_best_difficulty"),
        CheckConstraint("best_score BETWEEN 0 AND 100000 AND best_combo >= 0", name="ck_best_values"),
        CheckConstraint("is_perfect_play = 0 OR is_max_combo = 1", name="ck_best_achievement"),
        Index("ix_best_rank", "difficulty", "song_id", "instrument", "best_score"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    song_id: Mapped[str] = mapped_column(ForeignKey("songs.id", ondelete="RESTRICT"))
    instrument: Mapped[str]
    difficulty: Mapped[str]
    best_record_id: Mapped[UUID] = mapped_column(ForeignKey("play_records.id", ondelete="RESTRICT"), unique=True)
    best_score: Mapped[int]
    best_combo: Mapped[int]
    is_max_combo: Mapped[bool] = mapped_column(Boolean(create_constraint=True, name="ck_best_mc"))
    is_perfect_play: Mapped[bool] = mapped_column(Boolean(create_constraint=True, name="ck_best_pp"))
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utc_now)
    record: Mapped[PlayRecord] = relationship()
    song: Mapped[Song] = relationship()
