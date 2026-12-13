"""What frees storage, and what starts it. Which rows are due is the database's to say, so here it is only read off the statement."""

import asyncio
import logging
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI

from app import lifespan
# By name, because the fixture that keeps the sweep out of every other test replaces it on the module.
from app.lifespan import sweep_shares
from app.models import User
from app.services.shares.cleanup import cleanup_expired
from app.services.shares.reads import secret_for
from tests.data import PNG, pending, result, share
from tests.storage import FakeStorage


def test_deletes_the_object_then_the_row(session: MagicMock, storage: FakeStorage, ada: User) -> None:
    row = share(ada, expires_at=datetime.now(UTC) - timedelta(hours=1))
    storage.put(row.r2_key, PNG, secret_for(row.id))
    session.execute.side_effect = [result(row.id), result(row)]
    session.delete.side_effect = lambda _: storage.objects and pytest.fail("the row went first")

    asyncio.run(cleanup_expired(session))

    session.delete.assert_awaited_once_with(row)
    session.commit.assert_awaited_once()


def test_aborts_an_abandoned_upload(session: MagicMock, storage: FakeStorage, ada: User) -> None:
    row = pending(ada, created_at=datetime.now(UTC) - timedelta(hours=4))
    storage.uploads[row.r2_key] = {1: PNG}
    session.execute.side_effect = [result(row.id), result(row)]

    asyncio.run(cleanup_expired(session))

    assert storage.uploads == {}
    session.delete.assert_awaited_once_with(row)


def test_picks_the_expired_the_abandoned_and_the_ownerless(session: MagicMock) -> None:
    session.execute.return_value = result()

    asyncio.run(cleanup_expired(session))

    statement = session.execute.await_args.args[0].compile()
    assert "owner_id IS NULL" in str(statement)
    moments = sorted(value for value in statement.params.values() if isinstance(value, datetime))
    assert moments[1] - moments[0] == timedelta(hours=3)


def test_leaves_a_row_another_run_holds(session: MagicMock, ada: User) -> None:
    row = share(ada)
    session.execute.side_effect = [result(row.id), result()]

    asyncio.run(cleanup_expired(session))

    assert session.execute.await_args.args[0]._for_update_arg.skip_locked
    session.delete.assert_not_awaited()


def test_a_row_that_will_not_go_stays_and_does_not_stop_the_rest(session: MagicMock, storage: FakeStorage, ada: User) -> None:
    stuck, fine = share(ada), share(ada)
    storage.broken.add(stuck.r2_key)
    session.execute.side_effect = [result(stuck.id, fine.id), result(stuck), result(fine)]

    asyncio.run(cleanup_expired(session))

    session.delete.assert_awaited_once_with(fine)


class TestLifespan:
    @pytest.fixture
    def slept(self, monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
        """Stops the sweep at its second sleep, in place of two days."""
        slept = AsyncMock(side_effect=[None, asyncio.CancelledError])
        monkeypatch.setattr(asyncio, "sleep", slept)

        return slept

    def test_sweeps_on_startup_and_then_daily(self, monkeypatch: pytest.MonkeyPatch, slept: AsyncMock) -> None:
        ran = AsyncMock()
        monkeypatch.setattr(lifespan, "clean_up_shares", ran)

        with pytest.raises(asyncio.CancelledError):
            asyncio.run(sweep_shares())

        assert ran.await_count == 2
        assert [call.args for call in slept.await_args_list] == [(86_400,), (86_400,)]

    def test_a_failed_cleanup_is_logged_and_not_raised(
        self, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
    ) -> None:
        monkeypatch.setattr(lifespan, "cleanup_expired", AsyncMock(side_effect=RuntimeError("no database")))

        asyncio.run(lifespan.clean_up_shares())

        assert "cleaning up shares failed" in caplog.text

    def test_starts_without_storage_and_never_sweeps(
        self, caplog: pytest.LogCaptureFixture, sharing_off: None
    ) -> None:
        async def run() -> None:
            async with lifespan.lifespan(FastAPI()):
                await asyncio.sleep(0)

        with caplog.at_level(logging.WARNING):
            asyncio.run(run())

        assert "file sharing is off, not set: R2_BUCKET" in caplog.text
        lifespan.sweep_shares.assert_not_called()  # type: ignore[attr-defined]
