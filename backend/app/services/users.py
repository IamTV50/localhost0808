import uuid

from sqlalchemy import delete, select, tuple_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.dto.users import UserCreate
from app.models import RoleId, User
from app.services import roles as role_service
from app.services import sessions as session_service
from app.utils import cursor as cursor_codec
from app.utils.password import hash_password, verify_password


class UsernameTaken(Exception):
    pass


class WrongPassword(Exception):
    pass


class UnknownUsers(Exception):
    pass


class UnknownRole(Exception):
    pass


async def page(session: AsyncSession, limit: int, cursor: str | None) -> tuple[list[tuple[User, bool]], str | None]:
    """One page of every user with whether they have a live session, newest first, and the cursor for the next one or None at the end."""
    query = (
        select(User, session_service.active(session_service.now()))
        # id breaks ties so the order is total, which is what lets a single row name a position in it.
        .order_by(User.date_created.desc(), User.id.desc())
        # One more than asked for: whether another page exists is then known without a second count query.
        .limit(limit + 1)
    )

    if cursor is not None:
        moment, identifier = cursor_codec.decode(cursor)
        query = query.where(tuple_(User.date_created, User.id) < (moment, identifier))

    found = [(user, active) for user, active in (await session.execute(query)).all()]
    users = found[:limit]

    if len(found) <= limit:
        return users, None

    last, _ = users[-1]

    return users, cursor_codec.encode(last.date_created, last.id)


async def get_by_id(session: AsyncSession, user_id: uuid.UUID) -> User | None:
    return await session.get(User, user_id)


async def get_by_username(session: AsyncSession, username: str) -> User | None:
    result = await session.execute(select(User).where(User.username == username))
    return result.scalar_one_or_none()


async def create(session: AsyncSession, data: UserCreate) -> User:
    role_id = RoleId.GUEST if data.role_id is None else data.role_id

    # Checked up front: a role FK violation would otherwise land in the IntegrityError below and read as a taken username.
    if not await role_service.exists(session, role_id):
        raise UnknownRole(role_id)

    user = User(username=data.username, password_hash=await hash_password(data.password), role_id=role_id)
    session.add(user)

    # Caught rather than pre-checked: two simultaneous registrations both pass a SELECT, only the index settles it.
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise UsernameTaken(data.username) from exc

    await session.refresh(user)
    return user


async def rename(session: AsyncSession, user: User, username: str) -> User:
    user.username = username

    # Caught rather than pre-checked, for the same reason `create` catches it: only the unique index settles a race.
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise UsernameTaken(username) from exc

    await session.refresh(user)
    return user


async def change_role(session: AsyncSession, user: User, role_id: int) -> User:
    if not await role_service.exists(session, role_id):
        raise UnknownRole(role_id)

    user.role_id = role_id
    await session.commit()

    # Reloads the joined `role` too, which still holds the old one until then.
    await session.refresh(user)
    return user


async def change_password(session: AsyncSession, user: User, current_password: str, new_password: str) -> None:
    """The current password is verified even for your own account: the token proves the session, not the person holding it."""
    if not await verify_password(current_password, user.password_hash):
        raise WrongPassword(user.id)

    await reset_password(session, user, new_password)


async def reset_password(session: AsyncSession, user: User, new_password: str) -> None:
    """Ends every session of the user, the caller's own included, in the same commit as the new hash."""
    user.password_hash = await hash_password(new_password)
    await session_service.revoke_all(session, user.id)
    await session.commit()


async def delete_many(session: AsyncSession, ids: list[uuid.UUID]) -> None:
    wanted = set(ids)
    found = set((await session.execute(select(User.id).where(User.id.in_(wanted)))).scalars().all())

    # Checked before anything is deleted, so a selection holding one stale row leaves the other rows alone.
    if wanted != found:
        raise UnknownUsers(wanted - found)

    # A bulk delete rather than a loop of session.delete: notes go with their user through the FK's ON DELETE CASCADE, which only the database applies.
    await session.execute(delete(User).where(User.id.in_(wanted)))
    await session.commit()
