from sqlalchemy import CheckConstraint, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class Song(Base):
    __tablename__ = "songs"
    __table_args__ = (
        CheckConstraint("length(id) > 0 AND length(title) > 0 AND length(composer) > 0", name="ck_song_text"),
        CheckConstraint("bpm > 0 AND duration_ms > 0", name="ck_song_length"),
    )

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    title: Mapped[str]
    composer: Mapped[str]
    bpm: Mapped[int]
    duration_ms: Mapped[int]


class Chart(Base):
    __tablename__ = "charts"
    __table_args__ = (
        UniqueConstraint("song_id", "instrument", "difficulty", "version", name="uq_chart_version"),
        CheckConstraint("instrument IN ('flute','violin','piano','marimba','timpani','percussion')", name="ck_chart_instrument"),
        CheckConstraint("difficulty IN ('easy','normal','hard')", name="ck_chart_difficulty"),
        CheckConstraint("version > 0 AND total_notes > 0", name="ck_chart_numbers"),
        CheckConstraint("length(id) > 0 AND length(file_path) > 0", name="ck_chart_text"),
        Index("ix_charts_song", "song_id"),
    )

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    song_id: Mapped[str] = mapped_column(ForeignKey("songs.id", ondelete="RESTRICT"))
    instrument: Mapped[str]
    difficulty: Mapped[str]
    version: Mapped[int]
    total_notes: Mapped[int]
    file_path: Mapped[str]
    song: Mapped[Song] = relationship()
