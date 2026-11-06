from datetime import timedelta
from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.models import Role, RoleId, User
from app.services.auth import ACCESS_TOKEN_TYPE, REFRESH_COOKIE, REFRESH_TOKEN_TYPE, SESSION_MAX_AGE
from app.utils.token import decode
from tests.data import PASSWORD, Rows, SignIn, result, token, user

LOGIN = "/api/auth/login"
ME = "/api/auth/me"
REFRESH = "/api/auth/refresh"
LOGOUT = "/api/auth/logout"

REFUSED = {"detail": "invalid or expired token"}


def claims(token: str) -> dict[str, Any]:
    settings = get_settings()

    return decode(token, settings.jwt_secret_token, settings.jwt_algorithm)


def log_in(client: TestClient, session: MagicMock, who: User) -> Any:
    session.execute.return_value = result(who)

    return client.post(LOGIN, json={"username": who.username, "password": PASSWORD})


def plant(client: TestClient, refresh_token: str) -> None:
    """Stands in for the cookie login would have set, under the jar's domain and path, so a refresh's answer replaces it rather than sitting beside it."""
    client.cookies.set(REFRESH_COOKIE, refresh_token, domain="testserver.local", path="/api/auth")


def bearer(access_token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {access_token}"}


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


def test_login_sets_the_refresh_token_as_a_session_cookie(client: TestClient, session: MagicMock, ada: User) -> None:
    response = log_in(client, session, ada)

    assert response.json()["expires_in"] == 900

    cookie = response.headers["set-cookie"]
    attributes = {part.strip().split("=")[0].lower() for part in cookie.split(";")[1:]}

    assert cookie.startswith(f"{REFRESH_COOKIE}=")
    assert {"httponly", "secure", "samesite", "path"} <= attributes
    assert "max-age" not in attributes and "expires" not in attributes
    assert "SameSite=strict" in cookie and "Path=/api/auth" in cookie
    assert claims(client.cookies[REFRESH_COOKIE])["typ"] == REFRESH_TOKEN_TYPE


def test_refresh_hands_back_a_new_access_token_and_renews_the_cookie(client: TestClient, ada: User) -> None:
    plant(client, token(ada, REFRESH_TOKEN_TYPE, signed_in=timedelta(hours=2)))
    before = claims(client.cookies[REFRESH_COOKIE])

    response = client.post(REFRESH)

    assert response.status_code == 200
    assert response.json()["expires_in"] == 900
    assert client.get(ME, headers=bearer(response.json()["access_token"])).json()["username"] == "ada"

    after = claims(client.cookies[REFRESH_COOKIE])

    assert after["auth_time"] == before["auth_time"]
    assert after["exp"] > before["exp"]
    assert claims(response.json()["access_token"])["auth_time"] == before["auth_time"]


def test_refresh_needs_the_cookie(client: TestClient) -> None:
    response = client.post(REFRESH)

    assert response.status_code == 401
    assert response.json() == REFUSED


def test_refresh_refuses_a_session_idle_past_the_refresh_lifetime(client: TestClient, ada: User) -> None:
    plant(client, token(ada, REFRESH_TOKEN_TYPE, expires=timedelta(seconds=-1)))

    assert client.post(REFRESH).status_code == 401


def test_refresh_refuses_a_busy_session_past_its_maximum_age(client: TestClient, ada: User) -> None:
    plant(client, token(ada, REFRESH_TOKEN_TYPE, signed_in=SESSION_MAX_AGE + timedelta(seconds=1)))

    response = client.post(REFRESH)

    assert response.status_code == 401
    assert response.json() == REFUSED


def test_a_refresh_token_is_no_access_token(client: TestClient, ada: User) -> None:
    response = client.get(ME, headers=bearer(token(ada, REFRESH_TOKEN_TYPE)))

    assert response.status_code == 401
    assert response.json() == REFUSED


def test_an_access_token_is_no_refresh_token(client: TestClient, ada: User) -> None:
    plant(client, token(ada, ACCESS_TOKEN_TYPE))

    assert client.post(REFRESH).status_code == 401


def test_refresh_refuses_a_deleted_user(client: TestClient, rows: Rows) -> None:
    plant(client, token(user(rows[(Role, RoleId.GUEST)], "ghost"), REFRESH_TOKEN_TYPE))

    assert client.post(REFRESH).status_code == 401


def test_logout_clears_the_cookie_and_refresh_after_it_is_refused(client: TestClient, session: MagicMock, ada: User) -> None:
    log_in(client, session, ada)

    response = client.post(LOGOUT)

    assert response.status_code == 204
    assert response.headers["set-cookie"].startswith(f'{REFRESH_COOKIE}=""')
    assert "Max-Age=0" in response.headers["set-cookie"]
    assert REFRESH_COOKIE not in client.cookies
    assert client.post(REFRESH).status_code == 401
