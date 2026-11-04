import uuid
from datetime import UTC, datetime
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from app.models import User
from app.utils import cursor
from tests.data import SignIn, result, series, taken

SERIES = "/api/series"


def test_lists_a_page_and_the_cursor_to_the_next(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    first, second = series(ada, title="dark", bookmarked=True), series(ada, title="severance")
    session.execute.return_value = result(first, second)

    response = client.get(SERIES, params={"limit": 1})

    assert response.status_code == 200
    assert [one["title"] for one in response.json()["items"]] == ["dark"]
    assert cursor.decode_flagged(response.json()["next_cursor"]) == (True, first.date_last_updated, first.id)


def test_a_cursor_without_the_bookmark_flag_is_a_400(client: TestClient, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.get(SERIES, params={"cursor": cursor.encode(datetime.now(UTC), uuid.uuid4())})

    assert response.status_code == 400
    assert response.json() == {"detail": "invalid cursor"}


def test_a_search_is_trimmed_and_takes_its_wildcards_literally(
    client: TestClient, session: MagicMock, sign_in: SignIn, ada: User
) -> None:
    sign_in(ada)
    session.execute.return_value = result()

    client.get(SERIES, params={"q": " 50%_off/ "})

    statement = session.execute.await_args.args[0]
    assert "%50/%/_off//%" in statement.compile().params.values()


def test_tracks_a_new_series_from_the_first_episode(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.post(SERIES, json={"title": "severance"})

    assert response.status_code == 201
    assert {key: response.json()[key] for key in ("title", "season", "episode", "bookmarked", "completed")} == {
        "title": "severance",
        "season": 1,
        "episode": 1,
        "bookmarked": False,
        "completed": False,
    }
    assert session.add.call_args.args[0].user_id == ada.id


def test_a_title_already_tracked_is_a_409(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    session.commit.side_effect = taken()

    response = client.post(SERIES, json={"title": "Severance"})

    assert response.status_code == 409
    assert response.json() == {"detail": "already tracking that title"}
    session.rollback.assert_awaited_once()


def test_a_title_without_a_letter_or_digit_is_a_422(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.post(SERIES, json={"title": "!!!"})

    assert response.status_code == 422
    session.add.assert_not_called()


def test_reads_a_series(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    found = series(ada)
    session.execute.return_value = result(found)

    response = client.get(f"{SERIES}/{found.id}")

    assert response.status_code == 200
    assert response.json()["title"] == "severance"


def test_a_missing_series_is_a_404(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    session.execute.return_value = result()

    response = client.get(f"{SERIES}/{uuid.uuid4()}")

    assert response.status_code == 404
    assert response.json() == {"detail": "series not found"}


def test_an_update_changes_only_what_it_sends(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    found = series(ada, season=2, episode=3)
    session.execute.return_value = result(found)

    response = client.patch(f"{SERIES}/{found.id}", json={"episode": 4, "bookmarked": True})

    assert response.status_code == 200
    assert (response.json()["season"], response.json()["episode"], response.json()["bookmarked"]) == (2, 4, True)
    session.commit.assert_awaited_once()


def test_updating_a_missing_series_is_a_404(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    session.execute.return_value = result()

    response = client.patch(f"{SERIES}/{uuid.uuid4()}", json={"episode": 4})

    assert response.status_code == 404
    session.commit.assert_not_awaited()


def test_renaming_to_a_title_already_tracked_is_a_409(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    found = series(ada, title="dark")
    session.execute.return_value = result(found)
    session.commit.side_effect = taken()

    response = client.patch(f"{SERIES}/{found.id}", json={"title": "severance"})

    assert response.status_code == 409
    assert response.json() == {"detail": "already tracking that title"}


def test_deletes_a_series(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    found = series(ada)
    session.execute.return_value = result(found)

    response = client.delete(f"{SERIES}/{found.id}")

    assert response.status_code == 204
    session.delete.assert_awaited_once_with(found)
    session.commit.assert_awaited_once()


def test_deleting_a_missing_series_is_a_404(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    session.execute.return_value = result()

    response = client.delete(f"{SERIES}/{uuid.uuid4()}")

    assert response.status_code == 404
    session.delete.assert_not_awaited()
