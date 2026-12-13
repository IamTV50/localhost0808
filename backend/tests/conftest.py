from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any
from unittest.mock import AsyncMock, MagicMock, create_autospec

import pytest
from fastapi.testclient import TestClient
from limits.aio.storage import MemoryStorage
from limits.aio.strategies import MovingWindowRateLimiter
from sqlalchemy import DateTime
from sqlalchemy.ext.asyncio import AsyncSession

from app import lifespan
from app.config import get_settings
from app.lib import storage as r2
from app.lib.db import get_session
from app.main import app
from app.models import Role, RoleId, User, UserSession
from app.routes import shares as share_routes
from app.services import auth as auth_service
from app.services import rate_limit as rate_limit_service
from tests.data import Rows, SignIn, roles, user, user_session
from tests.storage import OPERATIONS, FakeStorage


@pytest.fixture(autouse=True)
def fresh_limiter(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rate_limit_service, "_limiter", MovingWindowRateLimiter(MemoryStorage()))


@pytest.fixture(autouse=True)
def storage(monkeypatch: pytest.MonkeyPatch) -> FakeStorage:
    """Automatic, so no test can reach R2."""
    fake = FakeStorage()

    for operation in OPERATIONS:
        monkeypatch.setattr(r2, operation, getattr(fake, operation))

    return fake


@pytest.fixture(autouse=True)
def cleanups(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    """Stands in for the cleanup that runs beside requests, which would take answers a test queued for its own."""
    monkeypatch.setattr(lifespan, "sweep_shares", AsyncMock())
    ran = AsyncMock()
    monkeypatch.setattr(share_routes, "clean_up_shares", ran)

    return ran


@pytest.fixture
def sharing_off(monkeypatch: pytest.MonkeyPatch) -> None:
    """A deployment whose R2 keys were never filled in."""
    monkeypatch.setattr(get_settings(), "r2_bucket", None)


@pytest.fixture
def rows() -> Rows:
    """What `session.get` answers from, by model and primary key."""
    return {(Role, role.id): role for role in roles()}


def _refresh(rows: Rows, row: Any) -> None:
    """Fills in what the database would after a write: column defaults, server timestamps, and a user's joined role."""
    now = datetime.now(UTC)

    for column in row.__table__.columns:
        if getattr(row, column.key) is not None:
            continue

        if column.default is not None:
            setattr(row, column.key, column.default.arg(None) if column.default.is_callable else column.default.arg)
        elif isinstance(column.type, DateTime):
            setattr(row, column.key, now)

    if isinstance(row, User):
        row.role = rows[(Role, row.role_id)]


@pytest.fixture
def session(rows: Rows) -> MagicMock:
    """The session every route gets. A test sets what `execute` returns, or what `commit` raises."""
    session = create_autospec(AsyncSession, instance=True)
    session.get.side_effect = lambda model, key: rows.get((model, key))
    session.refresh.side_effect = lambda row: _refresh(rows, row)
    # A login's new session is found again by later requests, the way a committed row would be.
    session.add.side_effect = lambda row: rows.__setitem__((UserSession, row.id), row) if isinstance(row, UserSession) else None

    return session


@pytest.fixture
def client(session: MagicMock) -> Iterator[TestClient]:
    app.dependency_overrides[get_session] = lambda: session

    # https, or the cookie jar keeps the `Secure` refresh cookie to itself.
    with TestClient(app, base_url="https://testserver") as client:
        yield client

    app.dependency_overrides.clear()


def _store(rows: Rows, row: User) -> User:
    rows[(User, row.id)] = row

    return row


@pytest.fixture
def ada(rows: Rows) -> User:
    return _store(rows, user(rows[(Role, RoleId.ADMIN)], "ada"))


@pytest.fixture
def gus(rows: Rows) -> User:
    return _store(rows, user(rows[(Role, RoleId.GUEST)], "gus"))


@pytest.fixture
def sign_in(client: TestClient, rows: Rows) -> SignIn:
    """Starts a live session for `user` in `rows` and sends its real access token with every later request. Resolves to that session."""

    def sign_in(user: User) -> UserSession:
        row = user_session(user)
        rows[(UserSession, row.id)] = row
        client.headers["Authorization"] = f"Bearer {auth_service.issue_tokens(row).access_token}"

        return row

    return sign_in
