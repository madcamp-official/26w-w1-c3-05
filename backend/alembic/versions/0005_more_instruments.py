"""Allow timpani and percussion charts.

SQLite cannot alter a CHECK constraint, so the affected tables are rebuilt. Their
children are removed first because foreign keys stay enabled during the migration.
"""
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

OLD = "instrument IN ('flute','violin','piano','marimba')"
NEW = "instrument IN ('flute','violin','piano','marimba','timpani','percussion')"
# Parents first. play_records is rebuilt unchanged because it references charts.
TABLES = ("charts", "play_records", "best_records")


def rebuild(before, after):
    conn = op.get_bind()
    # Acquire a SQLite write transaction before making schema changes.
    conn.exec_driver_sql("UPDATE charts SET version = version WHERE 0")
    saved = {}
    for table in TABLES:
        ddl = [row[0] for row in conn.exec_driver_sql(
            "SELECT sql FROM sqlite_master WHERE tbl_name = ? AND sql IS NOT NULL ORDER BY type DESC", (table,))]
        if table != "play_records" and before not in ddl[0]:
            raise ValueError(f"Unexpected {table} schema")
        # table_info leaves out generated columns, which cannot be inserted.
        columns = ", ".join(row[1] for row in conn.exec_driver_sql(f"PRAGMA table_info({table})"))
        conn.exec_driver_sql(f"CREATE TEMP TABLE copy_{table} AS SELECT {columns} FROM {table}")
        saved[table] = ddl, columns
    for table in reversed(TABLES):
        conn.exec_driver_sql(f"DROP TABLE {table}")
    for table in TABLES:
        ddl, columns = saved[table]
        for statement in ddl:
            conn.exec_driver_sql(statement.replace(before, after))
        conn.exec_driver_sql(f"INSERT INTO {table} ({columns}) SELECT {columns} FROM copy_{table}")
        conn.exec_driver_sql(f"DROP TABLE copy_{table}")
    if conn.exec_driver_sql("PRAGMA foreign_key_check").fetchall():
        raise ValueError("0005 foreign key integrity check failed")


def upgrade():
    rebuild(OLD, NEW)


def downgrade():
    if op.get_bind().exec_driver_sql(
            "SELECT count(*) FROM charts WHERE instrument IN ('timpani','percussion')").scalar():
        raise ValueError("0005 downgrade would lose timpani and percussion charts")
    rebuild(NEW, OLD)
