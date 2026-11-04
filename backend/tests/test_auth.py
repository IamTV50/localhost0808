from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from app.models import Role, RoleId, User
from tests.data import PASSWORD, Rows, SignIn, result, user

LOGIN = "/api/auth/login"
ME = "/api/auth/me"


def test_login_hands_back_a_token_that_signs_in(client: TestClient, session: MagicMock, ada: User) -> None:
    session.execute.return_value = result(ada)

    response = client.post(LOGIN, json={"username": "ada", "password": PASSWORD})

    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"

    me = client.get(ME, headers={"Authorization": f"Bearer {response.json()['access_token']}"})

    assert me.json() == {"id": str(ada.id), "username": "ada", "role": {"id": RoleId.ADMIN, "name": "admin"}}


def test_a_wrong_password_and_an_unknown_username_answer_alike(client: TestClient, session: MagicMock, ada: User) -> None:
    session.execute.side_effect = [result(ada), result()]

    wrong = client.post(LOGIN, json={"username": "ada", "password": "password2!"})
    unknown = client.post(LOGIN, json={"username": "nobody", "password": PASSWORD})

    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json() == {"detail": "invalid username or password"}


@pytest.mark.parametrize(
    ("body", "detail"),
    [
        ({}, "username and password are required"),
        ({"username": "ad", "password": PASSWORD}, "username and/or password is too short"),
        ({"username": "a" * 65, "password": PASSWORD}, "username and/or password is too long"),
    ],
)
def test_a_malformed_login_is_a_400(client: TestClient, session: MagicMock, body: dict[str, Any], detail: str) -> None:
    response = client.post(LOGIN, json=body)

    assert response.status_code == 400
    assert response.json() == {"detail": detail}
    session.execute.assert_not_awaited()


def test_the_sixth_attempt_in_a_minute_is_a_429(client: TestClient) -> None:
    for _ in range(5):
        assert client.post(LOGIN, json={}).status_code == 400

    response = client.post(LOGIN, json={})

    assert response.status_code == 429
    assert response.json() == {"detail": "too many attempts, try again later"}
    assert int(response.headers["Retry-After"]) > 0


def test_me_needs_a_token(client: TestClient) -> None:
    assert client.get(ME).status_code == 401


def test_me_refuses_a_token_that_does_not_verify(client: TestClient) -> None:
    response = client.get(ME, headers={"Authorization": "Bearer not-a-token"})

    assert response.status_code == 401
    assert response.json() == {"detail": "invalid or expired token"}


def test_me_refuses_the_token_of_a_deleted_user(client: TestClient, rows: Rows, sign_in: SignIn) -> None:
    sign_in(user(rows[(Role, RoleId.GUEST)], "ghost"))

    response = client.get(ME)

    assert response.status_code == 401
    assert response.json() == {"detail": "invalid or expired token"}
