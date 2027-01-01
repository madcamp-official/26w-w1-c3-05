"""create users and play records

Revision ID: 0001
Revises:
Create Date: 2027-01-01 13:54:41.427991

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0001'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('users',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('nickname', sa.String(length=12), nullable=False),
    sa.Column('token_hash', sa.String(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.CheckConstraint('length(nickname) BETWEEN 2 AND 12', name='ck_nickname_length'),
    sa.CheckConstraint('length(token_hash) > 0', name='ck_token_hash'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('token_hash')
    )
    op.create_table('play_records',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('play_id', sa.Uuid(), nullable=False),
    sa.Column('chart_id', sa.String(), nullable=False),
    sa.Column('instrument', sa.String(), nullable=False),
    sa.Column('difficulty', sa.String(), nullable=False),
    sa.Column('score', sa.Integer(), nullable=False),
    sa.Column('accuracy', sa.Numeric(precision=6, scale=3), sa.Computed('score / 1000.0', ), nullable=False),
    sa.Column('max_combo', sa.Integer(), nullable=False),
    sa.Column('perfect_count', sa.Integer(), nullable=False),
    sa.Column('great_count', sa.Integer(), nullable=False),
    sa.Column('good_count', sa.Integer(), nullable=False),
    sa.Column('wrong_count', sa.Integer(), nullable=False),
    sa.Column('miss_count', sa.Integer(), nullable=False),
    sa.Column('extra_hits', sa.Integer(), nullable=False),
    sa.Column('remaining_gauge', sa.Integer(), nullable=False),
    sa.Column('is_cleared', sa.Boolean(create_constraint=True, name='ck_clear'), nullable=False),
    sa.Column('progress', sa.Float(), nullable=True),
    sa.Column('played_at', sa.DateTime(), nullable=False),
    sa.Column('judgments', sa.JSON(), nullable=False),
    sa.Column('best_snapshot', sa.JSON(), nullable=False),
    sa.CheckConstraint("difficulty IN ('easy','normal','hard')", name='ck_difficulty'),
    sa.CheckConstraint("instrument IN ('flute','violin','piano','marimba')", name='ck_instrument'),
    sa.CheckConstraint('(is_cleared = 1 AND remaining_gauge BETWEEN 1 AND 100 AND progress IS NOT NULL AND progress = 100) OR (is_cleared = 0 AND remaining_gauge = 0 AND (progress IS NULL OR progress BETWEEN 0 AND 100))', name='ck_outcome'),
    sa.CheckConstraint('length(chart_id) > 0', name='ck_chart'),
    sa.CheckConstraint('max_combo BETWEEN 0 AND perfect_count + great_count + good_count', name='ck_combo'),
    sa.CheckConstraint('perfect_count >= 0 AND great_count >= 0 AND good_count >= 0 AND wrong_count >= 0 AND miss_count >= 0 AND extra_hits >= 0', name='ck_counts'),
    sa.CheckConstraint('score BETWEEN 0 AND 100000', name='ck_score'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id', 'play_id', name='uq_user_play')
    )
    with op.batch_alter_table('play_records', schema=None) as batch_op:
        batch_op.create_index('ix_history', ['user_id', sa.literal_column('played_at DESC'), 'id'], unique=False)
        batch_op.create_index('ix_instrument_rank', ['difficulty', 'is_cleared', 'instrument', sa.literal_column('score DESC'), sa.literal_column('max_combo DESC'), 'played_at', 'id'], unique=False)
        batch_op.create_index('ix_rank', ['difficulty', 'is_cleared', sa.literal_column('score DESC'), sa.literal_column('max_combo DESC'), 'played_at', 'id'], unique=False)



def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('play_records', schema=None) as batch_op:
        batch_op.drop_index('ix_rank')
        batch_op.drop_index('ix_instrument_rank')
        batch_op.drop_index('ix_history')

    op.drop_table('play_records')
    op.drop_table('users')
