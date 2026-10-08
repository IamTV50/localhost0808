"""users role id

Revision ID: a2abad28c7e8
Revises: 491851bfda27
Create Date: 2026-10-08 09:14:32.229522

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a2abad28c7e8'
down_revision: Union[str, Sequence[str], None] = '491851bfda27'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('role_id', sa.SmallInteger(), server_default=sa.text('2'), nullable=False))
    op.create_foreign_key('users_role_id_fkey', 'users', 'roles', ['role_id'], ['id'])
    # Every account that exists when this runs is the owner's, one per branch, so all of them become admins.
    op.execute("UPDATE users SET role_id = (SELECT id FROM roles WHERE name = 'ADMIN')")


def downgrade() -> None:
    op.drop_constraint('users_role_id_fkey', 'users', type_='foreignkey')
    op.drop_column('users', 'role_id')
