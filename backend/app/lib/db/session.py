from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from app.config import get_settings

settings = get_settings()

engine: AsyncEngine = create_async_engine(
    settings.sqlalchemy_url,
    # Neon suspends an idle compute and drops its connections; check the socket
    # before handing it out and retire it well before Neon does.
    pool_pre_ping=True,
    pool_recycle=300,
    connect_args={
        # Neon's -pooler endpoint is PgBouncer in transaction mode, which cannot
        # carry psycopg's server-side prepared statements between statements.
        "prepare_threshold": None,
    },
)

session_factory = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    """Request-scoped session. The caller owns the transaction — commit explicitly."""
    async with session_factory() as session:
        yield session


SessionDep = Annotated[AsyncSession, Depends(get_session)]
