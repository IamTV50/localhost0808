import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from app.dto.note import NoteCreate, NoteUpdate
from app.models import Note, User


class NoteNotFound(Exception):
    pass


async def list_for_user(session: AsyncSession, user: User) -> list[Note]:
    # A note holds up to 5 000 000 characters and the grid shows none of them, so leave content in the table.
    result = await session.execute(
        select(Note)
        .where(Note.user_id == user.id)
        .options(defer(Note.content, raiseload=True))
        .order_by(Note.date_last_updated.desc())
    )

    return list(result.scalars().all())


async def get_for_user(session: AsyncSession, user: User, note_id: uuid.UUID) -> Note:
    result = await session.execute(
        select(Note).where(Note.id == note_id, Note.user_id == user.id)
    )
    note = result.scalar_one_or_none()

    if note is None:
        raise NoteNotFound(note_id)

    return note


async def create(session: AsyncSession, user: User, data: NoteCreate) -> Note:
    note = Note(user_id=user.id, title=data.title, content=data.content)
    session.add(note)

    await session.commit()
    await session.refresh(note)

    return note


async def update(session: AsyncSession, user: User, note_id: uuid.UUID, data: NoteUpdate) -> Note:
    note = await get_for_user(session, user, note_id)

    # exclude_none as well as exclude_unset: both columns are NOT NULL, so an explicit null is nothing to apply.
    for field, value in data.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(note, field, value)

    await session.commit()
    await session.refresh(note)

    return note


async def delete(session: AsyncSession, user: User, note_id: uuid.UUID) -> None:
    note = await get_for_user(session, user, note_id)

    await session.delete(note)
    await session.commit()
