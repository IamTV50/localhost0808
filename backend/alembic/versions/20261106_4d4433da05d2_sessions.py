"""sessions

Revision ID: 4d4433da05d2
Revises: 408f553335f1
Create Date: 2026-11-06 10:19:35.790914

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '4d4433da05d2'
down_revision: Union[str, Sequence[str], None] = '408f553335f1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('sessions',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('remember', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('user_agent', sa.String(length=512), nullable=True),
    sa.Column('ip', sa.String(length=45), nullable=True),
    sa.Column('date_created', sa.DateTime(timezone=True), nullable=False),
    sa.Column('date_last_used', sa.DateTime(timezone=True), nullable=False),
    sa.Column('date_expires', sa.DateTime(timezone=True), nullable=False),
    sa.Column('is_expired', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('date_expired', sa.DateTime(timezone=True), nullable=True),
    sa.Column('date_revoked', sa.DateTime(timezone=True), nullable=True),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_sessions_user_id_live', 'sessions', ['user_id'], unique=False, postgresql_where=sa.text('NOT is_expired'))


def downgrade() -> None:
    op.drop_index('ix_sessions_user_id_live', table_name='sessions', postgresql_where=sa.text('NOT is_expired'))
    op.drop_table('sessions')
