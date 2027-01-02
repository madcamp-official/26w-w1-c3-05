"""Score plays out of 100,000 and derive accuracy from the score (API v1.4)."""

from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

JUDGED = "(perfect_count + great_count + good_count + wrong_count + miss_count)"
POINTS = "perfect_count * 100 + great_count * 80 + good_count * 50"


def rebuild(check, accuracy, kind):
    conn = op.get_bind()
    # Start a SQLite write transaction before any DDL, including on empty DBs.
    conn.exec_driver_sql("UPDATE play_records SET score = score WHERE 0")
    # A game over does not store the chart's note count, so old scores cannot be
    # converted. No chart was registered before this version, so none should exist.
    if conn.scalar(sa.text("SELECT count(*) FROM play_records")):
        raise ValueError("play_records must be empty: existing scores cannot be converted")
    # SQLite cannot INSERT into a generated column during Alembic's batch copy.
    with op.batch_alter_table("play_records", recreate="always") as batch:
        batch.drop_column("accuracy")
        batch.drop_constraint("ck_score", type_="check")
        batch.create_check_constraint("ck_score", check)
    op.add_column("play_records", sa.Column(
        "accuracy", kind, sa.Computed(accuracy, persisted=False), nullable=False,
    ))


def upgrade():
    rebuild(f"score BETWEEN 0 AND 100000 AND {JUDGED} > 0", "score / 1000.0", sa.Numeric(6, 3))


def downgrade():
    rebuild(f"score = {POINTS} AND {JUDGED} > 0", f"round(score * 1.0 / {JUDGED}, 2)", sa.Numeric(5, 2))
