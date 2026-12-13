from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from app.config import get_settings

settings = get_settings()

engine: AsyncEngine = create_async_engine(
    settings.sqlalchemy_url,
    # Neon suspends an idle compute and drops its connections, so check the socket and retire it early.
    pool_pre_ping=True,
    pool_recycle=300,
    # Neon's -pooler endpoint is PgBouncer in transaction mode and cannot carry prepared statements.
    connect_args={"prepare_threshold": None},
)

session_factory = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    """Request-scoped. The caller owns the transaction and commits explicitly."""
    async with session_factory() as session:
        yield session


SessionDep = Annotated[AsyncSession, Depends(get_session)]

# Closed when the route returns rather than when its answer has been sent, so a file streaming for minutes does not hold a connection for as long.
BriefSessionDep = Annotated[AsyncSession, Depends(get_session, scope="function")]
