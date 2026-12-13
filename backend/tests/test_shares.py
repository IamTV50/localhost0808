import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings, get_settings
from app.models import FileShare, ShareStatus, User
from app.services.shares import limits, uploads
from app.services.shares.reads import secret_for
from tests.data import PNG, SignIn, pending, result, share
from tests.storage import FakeStorage

SHARES = "/api/shares"
OFF = {"detail": "file sharing is not available"}
MISSING = {"detail": "share not found"}

PART = 16


@pytest.fixture
def small_parts(monkeypatch: pytest.MonkeyPatch) -> None:
    """So a two-part file is 32 bytes and not 64 MiB."""
    monkeypatch.setattr(uploads, "PART_SIZE_BYTES", PART)


def starting(used: int = 0) -> list[MagicMock]:
    """What the database answers while an upload starts: nothing to clean up, the lock, and the bytes already stored."""
    return [result(), result(), result(used)]


def added(session: MagicMock) -> FileShare:
    return next(call.args[0] for call in session.add.call_args_list if isinstance(call.args[0], FileShare))


def test_config_states_the_limits(client: TestClient, sign_in: SignIn, gus: User) -> None:
    sign_in(gus)

    response = client.get(f"{SHARES}/config")

    assert response.json() == {
        "available": True,
        "max_file_bytes": 524_288_000,
        "part_size_bytes": 33_554_432,
        "expiry_default_hours": 24,
        "expiry_presets_hours": [24, 48],
        "expiry_max_hours": 72,
    }


@pytest.mark.parametrize(
    ("method", "path"),
    [("get", ""), ("post", ""), ("get", "/config"), ("get", "/usage"), ("delete", f"/{uuid.uuid4()}")],
)
def test_every_route_needs_a_login(client: TestClient, method: str, path: str) -> None:
    assert client.request(method, SHARES + path).status_code == 401


def test_the_caps_fit_the_free_tier_together() -> None:
    assert sum(limits.STORAGE_CAP_BYTES.values()) < 10_000_000_000


class TestWithoutStorage:
    """A deployment with no R2 keys: the app runs, and this one feature says it is off."""

    @pytest.fixture(autouse=True)
    def off(self, sharing_off: None) -> None:
        pass

    def test_config_says_so(self, client: TestClient, sign_in: SignIn, ada: User) -> None:
        sign_in(ada)

        response = client.get(f"{SHARES}/config")

        assert response.status_code == 200
        assert response.json()["available"] is False

    @pytest.mark.parametrize(
        ("method", "path"),
        [
            ("get", ""),
            ("post", ""),
            ("get", "/usage"),
            ("put", f"/{uuid.uuid4()}/parts/1"),
            ("post", f"/{uuid.uuid4()}/complete"),
            ("post", f"/{uuid.uuid4()}/preview"),
            ("delete", f"/{uuid.uuid4()}"),
        ],
    )
    def test_the_rest_is_a_503(self, client: TestClient, sign_in: SignIn, ada: User, method: str, path: str) -> None:
        sign_in(ada)
        body = {"filename": "cat.png", "size_bytes": 1} if method == "post" else None

        response = client.request(method, SHARES + path, json=body)

        assert (response.status_code, response.json()) == (503, OFF)

    def test_the_rest_of_the_api_does_not_notice(self, client: TestClient, sign_in: SignIn, ada: User) -> None:
        sign_in(ada)

        assert client.get("/api/auth/me").status_code == 200


@pytest.mark.parametrize("blank", ["", "  "])
def test_a_blank_key_counts_as_missing(monkeypatch: pytest.MonkeyPatch, blank: str) -> None:
    monkeypatch.setenv("SHARE_MASTER_KEY", blank)

    assert Settings().missing_sharing_keys == ["SHARE_MASTER_KEY"]  # type: ignore[call-arg]


@pytest.mark.parametrize(
    "url",
    [
        "https://abc.eu.r2.cloudflarestorage.com",
        "https://abc.eu.r2.cloudflarestorage.com/",
        "https://abc.eu.r2.cloudflarestorage.com/the-bucket",
    ],
)
def test_the_endpoint_is_taken_as_cloudflare_shows_it(monkeypatch: pytest.MonkeyPatch, url: str) -> None:
    monkeypatch.setenv("R2_ENDPOINT_URL", url)

    assert Settings().r2_endpoint == "https://abc.eu.r2.cloudflarestorage.com"  # type: ignore[call-arg]


@pytest.mark.parametrize("url", ["abc.r2.cloudflarestorage.com", "http://abc.r2.cloudflarestorage.com"])
def test_an_endpoint_that_is_not_an_https_url_refuses_to_start(monkeypatch: pytest.MonkeyPatch, url: str) -> None:
    monkeypatch.setenv("R2_ENDPOINT_URL", url)

    with pytest.raises(ValidationError, match="r2_endpoint_url"):
        Settings()  # type: ignore[call-arg]


def test_a_master_key_of_the_wrong_length_refuses_to_start_and_is_not_echoed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SHARE_MASTER_KEY", "c2hvcnQ=")

    with pytest.raises(ValidationError) as raised:
        Settings()  # type: ignore[call-arg]

    assert "c2hvcnQ=" not in str(raised.value)


class TestStarting:
    def test_makes_a_pending_share_and_says_how_to_cut_the_file(
        self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, storage: FakeStorage
    ) -> None:
        sign_in(ada)
        session.execute.side_effect = starting()

        response = client.post(SHARES, json={"filename": "clip.mp4", "size_bytes": limits.PART_SIZE_BYTES + 1})

        assert response.status_code == 201
        row = added(session)
        assert response.json() == {"id": str(row.id), "part_size": limits.PART_SIZE_BYTES, "part_count": 2}
        assert (row.status, row.owner_id, row.is_public, row.expires_at) == (ShareStatus.PENDING, ada.id, False, None)
        assert row.upload_id is not None
        assert storage.secrets[row.r2_key] == secret_for(row.id)

    def test_defaults_to_a_day_and_private(self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
        sign_in(ada)
        session.execute.side_effect = starting()

        client.post(SHARES, json={"filename": "a.png", "size_bytes": 1})

        assert (added(session).expiry_hours, added(session).is_public) == (24, False)

    @pytest.mark.parametrize(
        "change",
        [{"size_bytes": 0}, {"size_bytes": limits.MAX_FILE_BYTES + 1}, {"expiry_hours": 0}, {"expiry_hours": 73}, {"filename": ""}],
    )
    def test_refuses_what_is_over_a_limit(
        self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, change: dict[str, object]
    ) -> None:
        sign_in(ada)

        response = client.post(SHARES, json={"filename": "a.png", "size_bytes": 1} | change)

        assert response.status_code == 422
        session.execute.assert_not_awaited()

    def test_takes_a_file_of_exactly_the_limit(self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
        sign_in(ada)
        session.execute.side_effect = starting()
        get_settings().app_env = "production"

        try:
            response = client.post(SHARES, json={"filename": "a.bin", "size_bytes": limits.MAX_FILE_BYTES})
        finally:
            get_settings().app_env = "development"

        assert (response.status_code, response.json()["part_count"]) == (201, 16)

    @pytest.mark.parametrize(("free", "status"), [(10, 201), (9, 507)])
    def test_the_quota_holds_to_the_byte(
        self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, storage: FakeStorage, free: int, status: int
    ) -> None:
        sign_in(ada)
        session.execute.side_effect = starting(used=limits.STORAGE_CAP_BYTES["development"] - free)

        response = client.post(SHARES, json={"filename": "a.png", "size_bytes": 10})

        assert response.status_code == status
        assert len(storage.uploads) == (1 if status == 201 else 0)

    def test_counts_under_the_lock_and_after_cleaning_up(
        self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, storage: FakeStorage
    ) -> None:
        sign_in(ada)
        old = share(ada, expires_at=datetime.now(UTC) - timedelta(minutes=1))
        storage.put(old.r2_key, PNG, secret_for(old.id))
        session.execute.side_effect = [result(old.id), result(old), result(), result(0)]

        response = client.post(SHARES, json={"filename": "a.png", "size_bytes": 1})

        assert response.status_code == 201
        session.delete.assert_awaited_once_with(old)
        assert old.r2_key not in storage.objects
        lock, count = (str(call.args[0]) for call in session.execute.await_args_list[2:4])
        assert "pg_advisory_xact_lock" in lock
        assert "sum(" in count

    def test_storage_being_down_is_a_502_and_leaves_no_row(
        self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, storage: FakeStorage
    ) -> None:
        sign_in(ada)
        session.execute.side_effect = starting()
        session.add.reset_mock()
        storage.broken.add("*")

        response = client.post(SHARES, json={"filename": "a.png", "size_bytes": 1})

        assert response.status_code == 502
        assert response.json() == {"detail": "storage is not answering, try again later"}
        session.add.assert_not_called()


@pytest.mark.usefixtures("small_parts")
class TestUploading:
    @pytest.fixture
    def row(self, ada: User, sign_in: SignIn, session: MagicMock, storage: FakeStorage) -> Iterator[FileShare]:
        sign_in(ada)
        row = pending(ada, size_bytes=PART + 4)
        storage.uploads[row.r2_key] = {}
        storage.secrets[row.r2_key] = secret_for(row.id)
        session.execute.return_value = result(row)

        yield row

    def test_takes_each_part_at_its_own_length(self, client: TestClient, row: FileShare, storage: FakeStorage) -> None:
        first = client.put(f"{SHARES}/{row.id}/parts/1", content=PNG[:PART])
        last = client.put(f"{SHARES}/{row.id}/parts/2", content=b"tail")

        assert (first.status_code, last.status_code) == (204, 204)
        assert storage.uploads[row.r2_key] == {1: PNG[:PART], 2: b"tail"}

    def test_reads_the_type_off_the_first_part_only(self, client: TestClient, row: FileShare, session: MagicMock) -> None:
        client.put(f"{SHARES}/{row.id}/parts/2", content=b"tail")
        before = session.execute.await_count
        client.put(f"{SHARES}/{row.id}/parts/1", content=PNG[:PART])

        written = session.execute.await_args.args[0]
        assert before == 1
        assert written.compile().params["mime_type"] == "image/png"

    @pytest.mark.parametrize(("number", "body"), [(1, b"short"), (2, b"longer than it is"), (3, b"tail")])
    def test_a_part_of_the_wrong_length_or_number_is_a_400(
        self, client: TestClient, row: FileShare, storage: FakeStorage, number: int, body: bytes
    ) -> None:
        response = client.put(f"{SHARES}/{row.id}/parts/{number}", content=body)

        assert response.status_code == 400
        assert storage.uploads[row.r2_key] == {}

    def test_a_body_that_lies_about_its_length_is_a_400(self, client: TestClient, row: FileShare, storage: FakeStorage) -> None:
        response = client.put(
            f"{SHARES}/{row.id}/parts/2", content=iter([b"more", b"than", b"four"]), headers={"Content-Length": "4"}
        )

        assert response.status_code == 400
        assert storage.uploads[row.r2_key] == {}

    def test_lets_go_of_the_connection_before_reading_the_body(
        self, client: TestClient, row: FileShare, session: MagicMock, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        commits_by_then: list[int] = []

        async def collect(chunks: object, expected: int) -> bytes:
            commits_by_then.append(session.commit.await_count)

            return b"tail"

        monkeypatch.setattr(uploads, "_collect", collect)
        client.put(f"{SHARES}/{row.id}/parts/2", content=b"tail")

        assert commits_by_then == [1]

    def test_a_finished_upload_takes_no_more_parts(self, client: TestClient, row: FileShare) -> None:
        row.status, row.upload_id = ShareStatus.READY, None

        assert client.put(f"{SHARES}/{row.id}/parts/1", content=PNG[:PART]).status_code == 409

    def test_somebody_elses_upload_is_a_404(self, client: TestClient, row: FileShare, session: MagicMock, ada: User) -> None:
        session.execute.return_value = result()

        response = client.put(f"{SHARES}/{row.id}/parts/1", content=PNG[:PART])

        assert (response.status_code, response.json()) == (404, MISSING)
        assert ada.id in session.execute.await_args.args[0].compile().params.values()

    def test_completing_starts_the_clock(self, client: TestClient, row: FileShare, storage: FakeStorage) -> None:
        row.is_public = True
        row.created_at, row.expiry_hours = datetime.now(UTC) - timedelta(hours=2), 48
        row.mime_type = "image/png"
        storage.uploads[row.r2_key] = {1: PNG[:PART], 2: b"tail"}

        response = client.post(f"{SHARES}/{row.id}/complete")

        assert response.status_code == 200
        assert response.json()["url"] == f"/f/{row.public_id}.png"
        assert (row.status, row.upload_id) == (ShareStatus.READY, None)
        assert row.expires_at is not None
        assert abs(row.expires_at - datetime.now(UTC) - timedelta(hours=48)) < timedelta(seconds=10)
        assert storage.objects[row.r2_key] == PNG[:PART] + b"tail"

    def test_completing_twice_gives_the_same_answer(self, client: TestClient, row: FileShare, storage: FakeStorage) -> None:
        storage.uploads[row.r2_key] = {1: PNG[:PART], 2: b"tail"}

        first, second = (client.post(f"{SHARES}/{row.id}/complete") for _ in range(2))

        assert first.json() == second.json()

    def test_completing_again_after_a_lost_commit_recovers(self, client: TestClient, row: FileShare, storage: FakeStorage) -> None:
        del storage.uploads[row.r2_key]
        storage.put(row.r2_key, bytes(PART + 4), secret_for(row.id))

        assert client.post(f"{SHARES}/{row.id}/complete").status_code == 200
        assert row.status == ShareStatus.READY

    def test_completing_with_a_part_missing_is_a_400_and_drops_it_all(
        self, client: TestClient, row: FileShare, session: MagicMock, storage: FakeStorage
    ) -> None:
        storage.uploads[row.r2_key] = {1: PNG[:PART]}

        response = client.post(f"{SHARES}/{row.id}/complete")

        assert response.status_code == 400
        assert storage.uploads == {}
        session.delete.assert_awaited_once_with(row)

    def test_cancelling_aborts_the_upload(self, client: TestClient, row: FileShare, session: MagicMock, storage: FakeStorage) -> None:
        assert client.delete(f"{SHARES}/{row.id}").status_code == 204
        assert storage.uploads == {}
        session.delete.assert_awaited_once_with(row)


class TestListing:
    def test_lists_the_users_live_links_soonest_first_and_cleans_up_after(
        self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, cleanups: AsyncMock
    ) -> None:
        sign_in(ada)
        one = share(ada, original_filename="My Cat.PNG", is_public=False)
        two = share(ada)
        session.execute.return_value = result(one, two)

        response = client.get(SHARES)

        assert response.status_code == 200
        # A private one links to the page behind the login, and does not give its public id away.
        assert [(row["filename"], row["url"], row["is_public"]) for row in response.json()] == [
            ("My Cat.PNG", f"/f-private/{one.id}", False),
            ("cat.png", f"/f/{two.public_id}.png", True),
        ]
        statement = str(session.execute.await_args.args[0])
        assert "expires_at > " in statement
        assert "ORDER BY file_shares.expires_at, file_shares.id" in statement
        cleanups.assert_awaited_once()

    def test_usage_answers_with_this_environments_cap(self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
        sign_in(ada)
        session.execute.return_value = result(1234)

        assert client.get(f"{SHARES}/usage").json() == {"used_bytes": 1234, "max_bytes": 500_000_000}


class TestDeleting:
    def test_deletes_the_object_and_the_row(
        self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, storage: FakeStorage
    ) -> None:
        sign_in(ada)
        row = share(ada)
        storage.put(row.r2_key, PNG, secret_for(row.id))
        session.execute.return_value = result(row)

        assert client.delete(f"{SHARES}/{row.id}").status_code == 204
        assert storage.objects == {}
        session.delete.assert_awaited_once_with(row)

    def test_keeps_the_row_when_the_object_will_not_go(
        self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, storage: FakeStorage
    ) -> None:
        sign_in(ada)
        row = share(ada)
        storage.broken.add(row.r2_key)
        session.execute.return_value = result(row)

        assert client.delete(f"{SHARES}/{row.id}").status_code == 502
        session.delete.assert_not_awaited()

    def test_somebody_elses_is_a_404(self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
        sign_in(ada)
        session.execute.return_value = result()

        response = client.delete(f"{SHARES}/{uuid.uuid4()}")

        assert (response.status_code, response.json()) == (404, MISSING)
