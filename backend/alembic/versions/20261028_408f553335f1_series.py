"""series

Revision ID: 408f553335f1
Revises: a2abad28c7e8
Create Date: 2026-10-28 09:37:52.760219

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '408f553335f1'
down_revision: Union[str, Sequence[str], None] = 'a2abad28c7e8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('series',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('date_created', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('date_last_updated', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('title', sa.String(length=200), nullable=False),
    sa.Column('season', sa.SmallInteger(), server_default=sa.text('1'), nullable=False),
    sa.Column('episode', sa.SmallInteger(), server_default=sa.text('1'), nullable=False),
    sa.Column('bookmarked', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('completed', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.CheckConstraint('episode >= 1', name='ck_series_episode_positive'),
    sa.CheckConstraint('season >= 1', name='ck_series_season_positive'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_series_user_id_order', 'series', ['user_id', 'bookmarked', 'date_last_updated', 'id'], unique=False)
    op.create_index('uq_series_user_id_title', 'series', ['user_id', sa.literal_column('lower(title)')], unique=True)


def downgrade() -> None:
    op.drop_index('uq_series_user_id_title', table_name='series')
    op.drop_index('ix_series_user_id_order', table_name='series')
    op.drop_table('series')
