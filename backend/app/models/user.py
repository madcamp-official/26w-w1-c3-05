from datetime import datetime
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, UTCDateTime, utc_now

if TYPE_CHECKING:
    from app.models.play_record import PlayRecord


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("length(nickname) BETWEEN 2 AND 12", name="ck_nickname_length"),
        CheckConstraint("length(token_hash) > 0", name="ck_token_hash"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    nickname: Mapped[str] = mapped_column(String(12))
    token_hash: Mapped[str] = mapped_column(unique=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utc_now)
    records: Mapped[list["PlayRecord"]] = relationship(
        back_populates="user", passive_deletes="all"
    )
