"""The raw bytes, by public link and by preview."""

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.lib.db import get_session
from app.main import app
from app.models import FileShare, User
from app.services.shares.reads import secret_for
from app.utils.token import encode
from tests.data import PNG, SignIn, pending, result, share
from tests.storage import FakeStorage

GONE = {"detail": "not found"}


def store(session: MagicMock, storage: FakeStorage, row: FileShare, body: bytes = PNG) -> FileShare:
    storage.put(row.r2_key, body, secret_for(row.id))
    session.execute.return_value = result(row)

    return row


def preview(client: TestClient, row: FileShare) -> dict[str, Any]:
    return client.post(f"/api/shares/{row.id}/preview").json()


class TestPublicLink:
    @pytest.mark.parametrize("suffix", ["", ".png", ".mp4", ".tar.gz"])
    def test_returns_the_raw_file_whatever_the_extension(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, ada: User, suffix: str
    ) -> None:
        row = store(session, storage, share(ada))

        response = client.get(f"/f/{row.public_id}{suffix}")

        assert (response.status_code, response.content) == (200, PNG)
        assert response.headers["content-type"] == "image/png"
        assert response.headers["content-length"] == str(len(PNG))
        assert response.headers["content-disposition"] == "inline"
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["referrer-policy"] == "no-referrer"
        assert response.headers["x-robots-tag"] == "noindex"
        assert row.public_id in session.execute.await_args.args[0].compile().params.values()

    def test_lets_go_of_storage_when_the_reader_hangs_up(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, ada: User
    ) -> None:
        row = store(session, storage, share(ada))
        app.dependency_overrides[get_session] = lambda: session
        started = asyncio.Event()

        async def run() -> None:
            async def receive() -> dict[str, Any]:
                await started.wait()

                return {"type": "http.disconnect"}

            async def send(message: dict[str, Any]) -> None:
                # The body never gets through, as on a connection whose reader has stopped.
                if message["type"] == "http.response.body":
                    started.set()
                    await asyncio.sleep(60)

            scope = {
                "type": "http",
                "asgi": {"version": "3.0", "spec_version": "2.3"},
                "http_version": "1.1",
                "method": "GET",
                "scheme": "https",
                "path": f"/f/{row.public_id}",
                "raw_path": b"",
                "query_string": b"",
                "root_path": "",
                "headers": [],
            }
            await asyncio.wait_for(app(scope, receive, send), timeout=5)

        asyncio.run(run())

        assert [download.closed for download in storage.downloads] == [True]

    def test_head_answers_the_same_headers_without_asking_storage(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, ada: User
    ) -> None:
        row = store(session, storage, share(ada))
        full = client.get(f"/f/{row.public_id}.png")
        storage.broken.add("*")

        head = client.head(f"/f/{row.public_id}.png")

        assert (head.status_code, head.content) == (200, b"")
        assert dict(head.headers) == dict(full.headers)

    def test_every_dead_link_answers_alike(self, client: TestClient, session: MagicMock, storage: FakeStorage, ada: User) -> None:
        now = datetime.now(UTC)
        dead = [
            None,
            share(ada, is_public=False),
            share(ada, expires_at=now - timedelta(seconds=1)),
            share(None),
            pending(ada, is_public=True),
            # Live by its row, with the object gone from R2.
            share(ada),
        ]
        answers = []

        for row in dead:
            session.execute.return_value = result() if row is None else result(row)
            response = client.get("/f/whatever.png")
            answers.append((response.status_code, response.json(), dict(response.headers)))

        assert answers[0][:2] == (404, GONE)
        assert answers[0][2]["cache-control"] == "no-store"
        assert all(answer == answers[0] for answer in answers)

    def test_a_link_dies_with_the_storage_settings(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, ada: User, sharing_off: None
    ) -> None:
        store(session, storage, share(ada))

        response = client.get("/f/whatever.png")

        assert (response.status_code, response.json()) == (404, GONE)

    @pytest.mark.parametrize("mime", [None, "image/svg+xml", "text/html"])
    def test_anything_off_the_allowlist_is_an_opaque_download(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, ada: User, mime: str | None
    ) -> None:
        store(session, storage, share(ada, mime_type=mime, original_filename="page.html"))

        response = client.get("/f/whatever.html")

        assert response.headers["content-type"] == "application/octet-stream"
        assert response.headers["content-disposition"] == "attachment"
        assert "page" not in str(response.headers)

    def test_storage_being_down_is_a_502_nobody_caches(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, ada: User
    ) -> None:
        store(session, storage, share(ada))
        storage.broken.add("*")

        response = client.get("/f/whatever.png")

        assert (response.status_code, response.headers["cache-control"]) == (502, "no-store")


class TestPreview:
    def test_streams_a_private_share_to_its_owner_with_its_name(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, sign_in: SignIn, ada: User
    ) -> None:
        sign_in(ada)
        row = store(session, storage, share(ada, is_public=False, original_filename='my "cät".png'))
        answer = preview(client, row)
        # What a media element sends: the url and nothing else.
        del client.headers["Authorization"]

        response = client.get(answer["url"])

        assert (answer["mime_type"], answer["previewable"]) == ("image/png", True)
        assert (answer["filename"], answer["size_bytes"]) == ('my "cät".png', len(PNG))
        assert datetime.fromisoformat(answer["created_at"]) == row.created_at
        assert (response.status_code, response.content) == (200, PNG)
        assert response.headers["content-disposition"] == "inline; filename*=UTF-8''my%20%22c%C3%A4t%22.png"
        assert response.headers["cache-control"] == "no-store"

    def test_a_type_that_cannot_be_shown_still_downloads(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, sign_in: SignIn, ada: User
    ) -> None:
        sign_in(ada)
        row = store(session, storage, share(ada, mime_type=None, original_filename="logo.svg"))
        answer = preview(client, row)

        response = client.get(answer["url"])

        assert answer["previewable"] is False
        assert response.headers["content-type"] == "application/octet-stream"
        assert response.headers["content-disposition"] == "attachment; filename*=UTF-8''logo.svg"

    def test_is_refused_for_an_expired_share(self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
        sign_in(ada)
        row = share(ada, expires_at=datetime.now(UTC) - timedelta(seconds=1))
        session.execute.return_value = result(row)

        assert client.post(f"/api/shares/{row.id}/preview").status_code == 404

    def test_the_token_opens_only_its_own_share(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, sign_in: SignIn, ada: User
    ) -> None:
        sign_in(ada)
        token = preview(client, store(session, storage, share(ada)))["url"].split("token=")[1]
        other = store(session, storage, share(ada))

        response = client.get(f"/api/shares/{other.id}/content", params={"token": token})

        assert (response.status_code, response.json()) == (404, GONE)

    def test_the_token_is_no_good_once_the_owner_changed(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, sign_in: SignIn, ada: User, gus: User
    ) -> None:
        sign_in(ada)
        row = store(session, storage, share(ada))
        url = preview(client, row)["url"]
        row.owner_id = gus.id

        assert client.get(url).status_code == 404

    def test_the_token_stops_starting_requests_after_its_five_minutes(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, ada: User
    ) -> None:
        row = store(session, storage, share(ada))
        settings = get_settings()

        def content(age: timedelta) -> int:
            claims = {
                "aud": "share-preview",
                "sub": str(row.id),
                "uid": str(ada.id),
                "exp": int((datetime.now(UTC) + timedelta(minutes=5) - age).timestamp()),
            }
            token = encode(claims, settings.jwt_secret_token, settings.jwt_algorithm)

            return client.get(f"/api/shares/{row.id}/content", params={"token": token}).status_code

        assert content(timedelta(minutes=4)) == 200
        assert content(timedelta(minutes=5, seconds=1)) == 404

    def test_a_preview_token_does_not_log_in_and_a_login_token_does_not_preview(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, sign_in: SignIn, ada: User
    ) -> None:
        sign_in(ada)
        row = store(session, storage, share(ada))
        login = client.headers["Authorization"].removeprefix("Bearer ")
        token = preview(client, row)["url"].split("token=")[1]

        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
        assert client.get(f"/api/shares/{row.id}/content", params={"token": login}).status_code == 404

    def test_is_gone_when_storage_is_not_set_up(
        self, client: TestClient, session: MagicMock, storage: FakeStorage, sign_in: SignIn, ada: User, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        sign_in(ada)
        url = preview(client, store(session, storage, share(ada)))["url"]
        monkeypatch.setattr(get_settings(), "r2_bucket", None)

        assert client.get(url).status_code == 404

    def test_somebody_elses_share_is_a_404(self, client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
        sign_in(ada)
        session.execute.return_value = result()

        assert client.post(f"/api/shares/{uuid.uuid4()}/preview").status_code == 404
