"""Use raw judgment points and judged-note accuracy (API v1.3)."""

from alembic import op
import sqlalchemy as sa

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

TOTAL = "(perfect_count + great_count + good_count + wrong_count + miss_count)"
POINTS = "perfect_count * 100 + great_count * 80 + good_count * 50"
COUNTS = ("perfect_count >= 0 AND great_count >= 0 AND good_count >= 0 "
          "AND wrong_count >= 0 AND miss_count >= 0")


def rebuild(*, legacy):
    conn = op.get_bind()
    # Start a SQLite write transaction before any DDL, including on empty DBs.
    conn.exec_driver_sql("UPDATE play_records SET score = score WHERE 0")
    if not legacy:
        if conn.scalar(sa.text(f"SELECT count(*) FROM play_records WHERE {TOTAL} = 0")):
            raise ValueError("Cannot convert a play with zero judgments")
        conn.exec_driver_sql(f"""
            UPDATE play_records SET score = {POINTS},
                judgments = (SELECT json_group_array(value)
                             FROM json_each(play_records.judgments) WHERE value != 'EXTRA')
        """)
    # SQLite cannot INSERT into a generated column during Alembic's batch copy.
    with op.batch_alter_table("play_records", recreate="always") as batch:
        batch.drop_column("accuracy")
        batch.drop_constraint("ck_counts", type_="check")
        batch.drop_constraint("ck_score", type_="check")
        if legacy:
            batch.add_column(sa.Column("extra_hits", sa.Integer, nullable=False, server_default="0"))
        else:
            batch.drop_column("extra_hits")
        batch.create_check_constraint("ck_counts", COUNTS + (" AND extra_hits >= 0" if legacy else ""))
        batch.create_check_constraint("ck_score", "score BETWEEN 0 AND 100000" if legacy
                                      else f"score = {POINTS} AND {TOTAL} > 0")
    if legacy:
        conn.exec_driver_sql(f"UPDATE play_records SET score = round(score * 1000.0 / {TOTAL})")
    expr = "score / 1000.0" if legacy else f"round(score * 1.0 / {TOTAL}, 2)"
    op.add_column("play_records", sa.Column(
        "accuracy", sa.Numeric(6, 3) if legacy else sa.Numeric(5, 2),
        sa.Computed(expr, persisted=False), nullable=False,
    ))


def upgrade():
    rebuild(legacy=False)


def downgrade():
    # Only restore the schema. Removed EXTRA events cannot be inferred.
    rebuild(legacy=True)
