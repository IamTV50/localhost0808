from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Role


async def list_all(session: AsyncSession) -> list[Role]:
    return list((await session.execute(select(Role).order_by(Role.id))).scalars().all())


async def exists(session: AsyncSession, role_id: int) -> bool:
    return await session.get(Role, role_id) is not None
