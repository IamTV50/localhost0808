import uuid

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.dto.users import UserCreate
from app.models import User
from app.utils.password import hash_password


class UsernameTaken(Exception):
    pass


async def get_by_id(session: AsyncSession, user_id: uuid.UUID) -> User | None:
    return await session.get(User, user_id)


async def get_by_username(session: AsyncSession, username: str) -> User | None:
    result = await session.execute(select(User).where(User.username == username))
    return result.scalar_one_or_none()


async def create(session: AsyncSession, data: UserCreate) -> User:
    user = User(username=data.username, password_hash=hash_password(data.password))
    session.add(user)

    # Caught rather than pre-checked: two simultaneous registrations both pass a SELECT, only the index settles it.
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise UsernameTaken(data.username) from exc

    await session.refresh(user)
    return user
