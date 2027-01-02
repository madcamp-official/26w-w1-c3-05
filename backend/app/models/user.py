from datetime import datetime
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, UTCDateTime, utc_now

if TYPE_CHECKING:
    from app.models.play_record import PlayRecord
    from app.models.session import LoginSession


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("length(nickname) BETWEEN 2 AND 12", name="ck_nickname_length"),
        CheckConstraint(
            "(account_type = 'GUEST' AND login_id IS NULL AND password_hash IS NULL) OR "
            "(account_type = 'MEMBER' AND login_id IS NOT NULL AND password_hash IS NOT NULL "
            "AND length(login_id) BETWEEN 4 AND 20 AND login_id = lower(login_id) "
            "AND length(password_hash) > 0)", name="ck_account_type",
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    account_type: Mapped[str] = mapped_column(String(6), default="GUEST")
    nickname: Mapped[str] = mapped_column(String(12, collation="NOCASE"), unique=True)
    login_id: Mapped[str | None] = mapped_column(String(20), unique=True)
    password_hash: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utc_now)
    records: Mapped[list["PlayRecord"]] = relationship(back_populates="user", passive_deletes="all")
    sessions: Mapped[list["LoginSession"]] = relationship(back_populates="user", passive_deletes="all")
