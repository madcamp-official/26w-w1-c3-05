from alembic import context

from app import models  # noqa: F401 - register all mapped tables
from app.db.base import Base, UTCDateTime
from app.db.database import engine


def render_item(kind, obj, context):
    if kind == "type" and isinstance(obj, UTCDateTime):
        return "sa.DateTime()"
    return False


options = dict(target_metadata=Base.metadata, render_as_batch=True, render_item=render_item)
if context.is_offline_mode():
    context.configure(url=engine.url, literal_binds=True, **options)
    with context.begin_transaction():
        context.run_migrations()
else:
    with engine.connect() as connection:
        context.configure(connection=connection, **options)
        with context.begin_transaction():
            context.run_migrations()
