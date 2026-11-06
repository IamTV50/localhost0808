import uuid
from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from app.models import RoleId, User
from app.utils import cursor
from tests.data import PASSWORD, PASSWORD_HASH, SignIn, result, taken

USERS = "/api/users"


def ends_every_session_of(session: MagicMock, owner: User) -> bool:
    """Whether a revoking UPDATE ran over all of `owner`'s sessions, sparing none."""
    for call in session.execute.await_args_list:
        statement = call.args[0]
        text = str(statement)

        if text.startswith("UPDATE sessions SET is_expired") and "date_revoked" in text:
            return owner.id in statement.compile().params.values() and "sessions.id !=" not in text

    return False


def test_an_admin_lists_a_page_and_the_cursor_to_the_next(
    client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, gus: User
) -> None:
    sign_in(ada)
    session.execute.return_value = result((gus, False), (ada, True))

    response = client.get(USERS, params={"limit": 1})

    assert response.status_code == 200
    assert [(one["username"], one["active"]) for one in response.json()["items"]] == [("gus", False)]
    assert response.json()["next_cursor"] == cursor.encode(gus.date_created, gus.id)


def test_the_list_says_who_has_a_live_session(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, gus: User) -> None:
    sign_in(ada)
    session.execute.return_value = result((gus, False), (ada, True))

    response = client.get(USERS)

    assert {one["username"]: one["active"] for one in response.json()["items"]} == {"gus": False, "ada": True}
    assert "EXISTS (SELECT sessions.id" in str(session.execute.await_args.args[0])


def test_a_cursor_that_does_not_decode_is_a_400(client: TestClient, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.get(USERS, params={"cursor": "not-a-cursor"})

    assert response.status_code == 400
    assert response.json() == {"detail": "invalid cursor"}


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("GET", USERS, None),
        ("POST", f"{USERS}/register", {"username": "newbie", "password": PASSWORD}),
        ("DELETE", USERS, {"ids": [str(uuid.uuid4())]}),
        ("PATCH", f"{USERS}/{{id}}/role", {"role_id": RoleId.ADMIN}),
        ("PATCH", f"{USERS}/{{id}}/password/reset", {"new_password": PASSWORD}),
    ],
)
def test_a_guest_is_refused_every_admin_endpoint(
    client: TestClient,
    session: MagicMock,
    sign_in: SignIn,
    ada: User,
    gus: User,
    method: str,
    path: str,
    body: dict[str, Any] | None,
) -> None:
    sign_in(gus)

    response = client.request(method, path.format(id=ada.id), json=body)

    assert response.status_code == 403
    assert response.json() == {"detail": "admins only"}
    session.execute.assert_not_awaited()
    session.commit.assert_not_awaited()


def test_an_admin_registers_a_guest(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.post(f"{USERS}/register", json={"username": "newbie", "password": PASSWORD})

    assert response.status_code == 201
    assert response.json()["username"] == "newbie"
    assert response.json()["role"] == {"id": RoleId.GUEST, "name": "guest"}
    assert session.add.call_args.args[0].password_hash.startswith("$argon2")
    session.commit.assert_awaited_once()


def test_registering_a_taken_username_is_a_409(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)
    session.commit.side_effect = taken()

    response = client.post(f"{USERS}/register", json={"username": "gus", "password": PASSWORD})

    assert response.status_code == 409
    assert response.json() == {"detail": "username already taken"}
    session.rollback.assert_awaited_once()


def test_registering_with_an_unknown_role_is_a_400(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.post(f"{USERS}/register", json={"username": "newbie", "password": PASSWORD, "role_id": 99})

    assert response.status_code == 400
    assert response.json() == {"detail": "unknown role"}
    session.add.assert_not_called()


def test_a_password_without_a_number_is_a_422(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.post(f"{USERS}/register", json={"username": "newbie", "password": "password!"})

    assert response.status_code == 422
    session.add.assert_not_called()


def test_an_admin_deletes_users(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, gus: User) -> None:
    sign_in(ada)
    session.execute.side_effect = [result(gus.id), result()]

    response = client.request("DELETE", USERS, json={"ids": [str(gus.id)]})

    assert response.status_code == 204
    session.commit.assert_awaited_once()


def test_an_admin_cannot_delete_themselves(
    client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, gus: User
) -> None:
    sign_in(ada)

    response = client.request("DELETE", USERS, json={"ids": [str(gus.id), str(ada.id)]})

    assert response.status_code == 400
    assert response.json() == {"detail": "you cannot delete yourself"}
    session.execute.assert_not_awaited()


def test_one_stale_id_deletes_nobody(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, gus: User) -> None:
    sign_in(ada)
    session.execute.return_value = result(gus.id)

    response = client.request("DELETE", USERS, json={"ids": [str(gus.id), str(uuid.uuid4())]})

    assert response.status_code == 400
    assert response.json() == {"detail": "one of those users no longer exists"}
    session.commit.assert_not_awaited()


def test_an_admin_changes_a_role(client: TestClient, sign_in: SignIn, ada: User, gus: User) -> None:
    sign_in(ada)

    response = client.patch(f"{USERS}/{gus.id}/role", json={"role_id": RoleId.ADMIN})

    assert response.status_code == 200
    assert response.json()["role"] == {"id": RoleId.ADMIN, "name": "admin"}


def test_an_admin_cannot_change_their_own_role(client: TestClient, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.patch(f"{USERS}/{ada.id}/role", json={"role_id": RoleId.GUEST})

    assert response.status_code == 400
    assert response.json() == {"detail": "you cannot change your own role"}


def test_changing_the_role_of_a_missing_user_is_a_404(client: TestClient, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.patch(f"{USERS}/{uuid.uuid4()}/role", json={"role_id": RoleId.ADMIN})

    assert response.status_code == 404
    assert response.json() == {"detail": "user not found"}


def test_changing_to_an_unknown_role_is_a_400(
    client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, gus: User
) -> None:
    sign_in(ada)

    response = client.patch(f"{USERS}/{gus.id}/role", json={"role_id": 99})

    assert response.status_code == 400
    assert response.json() == {"detail": "unknown role"}
    session.commit.assert_not_awaited()


def test_anyone_reads_their_own_account(client: TestClient, sign_in: SignIn, gus: User) -> None:
    sign_in(gus)

    response = client.get(f"{USERS}/{gus.id}")

    assert response.status_code == 200
    assert response.json()["username"] == "gus"


def test_someone_elses_account_reads_as_missing_even_for_an_admin(
    client: TestClient, sign_in: SignIn, ada: User, gus: User
) -> None:
    sign_in(ada)

    response = client.get(f"{USERS}/{gus.id}")

    assert response.status_code == 404
    assert response.json() == {"detail": "user not found"}


def test_anyone_renames_themselves(client: TestClient, session: MagicMock, sign_in: SignIn, gus: User) -> None:
    sign_in(gus)

    response = client.patch(f"{USERS}/{gus.id}", json={"username": "gustav"})

    assert response.status_code == 200
    assert response.json()["username"] == "gustav"
    session.commit.assert_awaited_once()


def test_an_admin_renames_anyone(client: TestClient, sign_in: SignIn, ada: User, gus: User) -> None:
    sign_in(ada)

    response = client.patch(f"{USERS}/{gus.id}", json={"username": "gustav"})

    assert response.status_code == 200
    assert gus.username == "gustav"


def test_a_guest_cannot_rename_anyone_else(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, gus: User) -> None:
    sign_in(gus)

    response = client.patch(f"{USERS}/{ada.id}", json={"username": "gustav"})

    assert response.status_code == 403
    assert response.json() == {"detail": "you can only change your own account"}
    session.commit.assert_not_awaited()


def test_renaming_to_a_taken_username_is_a_409(client: TestClient, session: MagicMock, sign_in: SignIn, gus: User) -> None:
    sign_in(gus)
    session.commit.side_effect = taken()

    response = client.patch(f"{USERS}/{gus.id}", json={"username": "ada"})

    assert response.status_code == 409
    assert response.json() == {"detail": "username already taken"}


def test_changing_your_password_takes_the_current_one(client: TestClient, session: MagicMock, sign_in: SignIn, gus: User) -> None:
    sign_in(gus)

    response = client.patch(
        f"{USERS}/{gus.id}/password", json={"current_password": PASSWORD, "new_password": "password2!"}
    )

    assert response.status_code == 204
    assert gus.password_hash != PASSWORD_HASH
    session.commit.assert_awaited_once()
    assert ends_every_session_of(session, gus)


def test_a_wrong_current_password_is_a_400(client: TestClient, session: MagicMock, sign_in: SignIn, gus: User) -> None:
    sign_in(gus)

    response = client.patch(
        f"{USERS}/{gus.id}/password", json={"current_password": "password9!", "new_password": "password2!"}
    )

    assert response.status_code == 400
    assert response.json() == {"detail": "current password is wrong"}
    session.commit.assert_not_awaited()


def test_nobody_changes_someone_elses_password(client: TestClient, sign_in: SignIn, ada: User, gus: User) -> None:
    sign_in(ada)

    response = client.patch(
        f"{USERS}/{gus.id}/password", json={"current_password": PASSWORD, "new_password": "password2!"}
    )

    assert response.status_code == 403
    assert response.json() == {"detail": "you can only change your own account"}


def test_an_admin_resets_a_password(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, gus: User) -> None:
    sign_in(ada)

    response = client.patch(f"{USERS}/{gus.id}/password/reset", json={"new_password": "password2!"})

    assert response.status_code == 204
    assert gus.password_hash != PASSWORD_HASH
    session.commit.assert_awaited_once()
    assert ends_every_session_of(session, gus)


def test_resetting_a_missing_user_is_a_404(client: TestClient, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.patch(f"{USERS}/{uuid.uuid4()}/password/reset", json={"new_password": "password2!"})

    assert response.status_code == 404
    assert response.json() == {"detail": "user not found"}
