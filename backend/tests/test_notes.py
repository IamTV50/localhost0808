import uuid
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from app.dto.note import CONTENT_MAX_CHARS
from app.models import User
from app.utils import cursor
from tests.data import SignIn, note, result

NOTES = "/api/notes"


def test_lists_a_page_and_the_cursor_to_the_next(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    first, second = note(ada, title="first"), note(ada, title="second")
    session.execute.return_value = result(first, second)

    response = client.get(NOTES, params={"limit": 1})

    assert response.status_code == 200
    assert [one["title"] for one in response.json()["items"]] == ["first"]
    assert "content" not in response.json()["items"][0]
    assert response.json()["next_cursor"] == cursor.encode(first.date_last_updated, first.id)


def test_the_last_page_has_no_cursor(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    session.execute.return_value = result(note(ada))

    response = client.get(NOTES)

    assert len(response.json()["items"]) == 1
    assert response.json()["next_cursor"] is None


def test_a_cursor_that_does_not_decode_is_a_400(client: TestClient, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.get(NOTES, params={"cursor": "not-a-cursor"})

    assert response.status_code == 400
    assert response.json() == {"detail": "invalid cursor"}


def test_creates_a_note(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.post(NOTES, json={"title": "groceries", "content": "- milk"})

    assert response.status_code == 201
    assert response.json()["title"] == "groceries"
    assert response.json()["content"] == "- milk"
    assert response.json()["favorite"] is False
    assert session.add.call_args.args[0].user_id == ada.id


def test_a_note_over_the_character_limit_is_a_413(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.post(NOTES, json={"title": "long", "content": "a" * (CONTENT_MAX_CHARS + 1)})

    assert response.status_code == 413
    assert response.json() == {"detail": f"note is longer than {CONTENT_MAX_CHARS} characters"}
    session.add.assert_not_called()


def test_reads_a_note(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    found = note(ada)
    session.execute.return_value = result(found)

    response = client.get(f"{NOTES}/{found.id}")

    assert response.status_code == 200
    assert response.json()["content"] == "- milk"


def test_a_missing_note_is_a_404(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    session.execute.return_value = result()

    response = client.get(f"{NOTES}/{uuid.uuid4()}")

    assert response.status_code == 404
    assert response.json() == {"detail": "note not found"}


def test_an_update_changes_only_what_it_sends(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    found = note(ada, title="old", content="kept")
    session.execute.return_value = result(found)

    response = client.patch(f"{NOTES}/{found.id}", json={"title": "new"})

    assert response.status_code == 200
    assert response.json()["title"] == "new"
    assert response.json()["content"] == "kept"
    session.commit.assert_awaited_once()


def test_updating_a_missing_note_is_a_404(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    session.execute.return_value = result()

    response = client.patch(f"{NOTES}/{uuid.uuid4()}", json={"title": "new"})

    assert response.status_code == 404
    session.commit.assert_not_awaited()


def test_deletes_a_note(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    found = note(ada)
    session.execute.return_value = result(found)

    response = client.delete(f"{NOTES}/{found.id}")

    assert response.status_code == 204
    session.delete.assert_awaited_once_with(found)
    session.commit.assert_awaited_once()


def test_deleting_a_missing_note_is_a_404(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    session.execute.return_value = result()

    response = client.delete(f"{NOTES}/{uuid.uuid4()}")

    assert response.status_code == 404
    session.delete.assert_not_awaited()
