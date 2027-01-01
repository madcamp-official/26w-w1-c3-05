from collections.abc import Iterator

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import BACKEND_ROOT, Settings


def build_engine(database_url: str) -> Engine:
    url = make_url(database_url)
    if url.get_backend_name() != "sqlite":
        raise ValueError("Expected a SQLite DATABASE_URL")
    in_memory = url.database in (None, "", ":memory:")
    if not in_memory:
        url = url.set(database=str((BACKEND_ROOT / url.database).resolve()))
    engine = create_engine(
        url,
        connect_args={"check_same_thread": False, "timeout": 10},
        poolclass=StaticPool if in_memory else None,
    )

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")

    return engine


engine = build_engine(Settings().database_url)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """One session per request. The service owns the commit boundary."""
    with SessionLocal() as session:
        try:
            yield session
        except Exception:
            session.rollback()
            raise
