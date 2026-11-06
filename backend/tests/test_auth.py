import uuid
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.models import RoleId, User, UserSession
from app.services.auth import ACCESS_TOKEN_TYPE, REFRESH_COOKIE, REFRESH_TOKEN_TYPE
from app.utils.token import decode, encode
from tests.data import PASSWORD, Rows, SignIn, result, token, user_session

LOGIN = "/api/auth/login"
ME = "/api/auth/me"
REFRESH = "/api/auth/refresh"
LOGOUT = "/api/auth/logout"

REFUSED = {"detail": "invalid or expired token"}
THIRTY_DAYS = 30 * 24 * 3600


def claims(token: str) -> dict[str, Any]:
    settings = get_settings()

    return decode(token, settings.jwt_secret_token, settings.jwt_algorithm)


def log_in(client: TestClient, session: MagicMock, who: User, **extra: Any) -> Any:
    session.execute.return_value = result(who)

    return client.post(LOGIN, json={"username": who.username, "password": PASSWORD} | extra)


def stored(rows: Rows, response: Any) -> UserSession:
    """The session row a login answered for."""
    return rows[(UserSession, uuid.UUID(claims(response.json()["access_token"])["sid"]))]


def keep(rows: Rows, row: UserSession) -> UserSession:
    rows[(UserSession, row.id)] = row

    return row


def plant(client: TestClient, refresh_token: str) -> None:
    """Stands in for the cookie login would have set, under the jar's domain and path, so a refresh's answer replaces it rather than sitting beside it."""
    client.cookies.set(REFRESH_COOKIE, refresh_token, domain="testserver.local", path="/api/auth")


def bearer(access_token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {access_token}"}


def test_login_hands_back_a_token_that_signs_in(client: TestClient, session: MagicMock, ada: User) -> None:
    response = log_in(client, session, ada)

    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"

    me = client.get(ME, headers=bearer(response.json()["access_token"]))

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
    response = client.get(ME, headers=bearer("not-a-token"))

    assert response.status_code == 401
    assert response.json() == REFUSED


def test_me_refuses_a_session_that_is_gone(client: TestClient, rows: Rows, sign_in: SignIn, gus: User) -> None:
    row = sign_in(gus)
    # What the foreign key's cascade does to a deleted user's sessions.
    del rows[(UserSession, row.id)]

    response = client.get(ME)

    assert response.status_code == 401
    assert response.json() == REFUSED


def test_login_starts_a_session_behind_a_browser_session_cookie(
    client: TestClient, session: MagicMock, rows: Rows, ada: User
) -> None:
    response = log_in(client, session, ada)

    assert response.json()["expires_in"] == 900

    cookie = response.headers["set-cookie"]
    attributes = {part.strip().split("=")[0].lower() for part in cookie.split(";")[1:]}

    assert cookie.startswith(f"{REFRESH_COOKIE}=")
    assert {"httponly", "secure", "samesite", "path"} <= attributes
    assert "max-age" not in attributes and "expires" not in attributes
    assert "SameSite=strict" in cookie and "Path=/api/auth" in cookie

    row = stored(rows, response)
    refresh_claims = claims(client.cookies[REFRESH_COOKIE])

    assert row.user_id == ada.id and row.remember is False and row.is_expired is False
    assert row.user_agent == "testclient"
    assert row.date_expires - row.date_created == timedelta(hours=12)
    assert refresh_claims["typ"] == REFRESH_TOKEN_TYPE and refresh_claims["sid"] == str(row.id)
    session.commit.assert_awaited()


def test_a_remembered_login_lasts_thirty_days_in_a_lasting_cookie(
    client: TestClient, session: MagicMock, rows: Rows, ada: User
) -> None:
    response = log_in(client, session, ada, remember=True)
    row = stored(rows, response)

    assert row.remember is True
    assert row.date_expires - row.date_created == timedelta(days=30)
    assert any(f"Max-Age={age}" in response.headers["set-cookie"] for age in (THIRTY_DAYS, THIRTY_DAYS - 1))


def test_login_flags_the_sessions_that_lapsed(client: TestClient, session: MagicMock, ada: User) -> None:
    log_in(client, session, ada)

    statements = [str(call.args[0]) for call in session.execute.await_args_list]

    assert any(statement.startswith("UPDATE sessions SET is_expired") for statement in statements)


def test_refresh_hands_back_a_new_access_token_and_renews_the_cookie(client: TestClient, rows: Rows, ada: User) -> None:
    row = keep(rows, user_session(ada, age=timedelta(hours=2), idle=timedelta(minutes=30)))
    before = datetime.now(UTC).replace(microsecond=0)
    plant(client, token(row, REFRESH_TOKEN_TYPE))

    response = client.post(REFRESH)

    assert response.status_code == 200
    assert response.json()["expires_in"] == 900
    assert client.get(ME, headers=bearer(response.json()["access_token"])).json()["username"] == "ada"
    assert row.date_last_used >= before

    renewed = claims(client.cookies[REFRESH_COOKIE])

    assert renewed["sid"] == str(row.id)
    assert renewed["exp"] >= int((before + timedelta(minutes=59)).timestamp())


def test_refresh_needs_the_cookie(client: TestClient) -> None:
    response = client.post(REFRESH)

    assert response.status_code == 401
    assert response.json() == REFUSED


def test_an_idle_session_cannot_refresh_and_is_flagged_as_lapsed(client: TestClient, rows: Rows, ada: User) -> None:
    row = keep(rows, user_session(ada, age=timedelta(hours=3), idle=timedelta(hours=2)))
    plant(client, token(row, REFRESH_TOKEN_TYPE))

    response = client.post(REFRESH)

    assert response.status_code == 401
    assert response.json() == REFUSED
    assert row.is_expired is True
    assert row.date_expired == row.date_last_used + timedelta(hours=1)
    assert row.date_revoked is None


def test_a_busy_session_cannot_refresh_past_its_twelve_hours(client: TestClient, rows: Rows, ada: User) -> None:
    row = keep(rows, user_session(ada, age=timedelta(hours=12, seconds=1)))
    plant(client, token(row, REFRESH_TOKEN_TYPE))

    assert client.post(REFRESH).status_code == 401
    assert row.is_expired is True
    assert row.date_expired == row.date_expires


def test_a_remembered_session_has_no_idle_timeout(client: TestClient, rows: Rows, ada: User) -> None:
    row = keep(rows, user_session(ada, remember=True, age=timedelta(days=3), idle=timedelta(days=2)))
    plant(client, token(row, REFRESH_TOKEN_TYPE))

    response = client.post(REFRESH)

    assert response.status_code == 200
    assert "Max-Age=" in response.headers["set-cookie"]


def test_a_remembered_session_ends_after_thirty_days(client: TestClient, rows: Rows, ada: User) -> None:
    row = keep(rows, user_session(ada, remember=True, age=timedelta(days=30, seconds=1)))
    plant(client, token(row, REFRESH_TOKEN_TYPE))

    assert client.post(REFRESH).status_code == 401


def test_a_revoked_session_cannot_refresh(client: TestClient, rows: Rows, ada: User) -> None:
    now = datetime.now(UTC)
    row = keep(rows, user_session(ada, is_expired=True, date_expired=now, date_revoked=now))
    plant(client, token(row, REFRESH_TOKEN_TYPE))

    assert client.post(REFRESH).status_code == 401
    assert row.date_revoked == now


def test_a_revoked_session_is_refused_at_its_next_request(client: TestClient, sign_in: SignIn, gus: User) -> None:
    row = sign_in(gus)

    assert client.get(ME).status_code == 200

    row.is_expired = True

    assert client.get(ME).status_code == 401


def test_a_refresh_token_is_no_access_token(client: TestClient, rows: Rows, ada: User) -> None:
    row = keep(rows, user_session(ada))

    response = client.get(ME, headers=bearer(token(row, REFRESH_TOKEN_TYPE)))

    assert response.status_code == 401
    assert response.json() == REFUSED


def test_an_access_token_is_no_refresh_token(client: TestClient, rows: Rows, ada: User) -> None:
    row = keep(rows, user_session(ada))
    plant(client, token(row, ACCESS_TOKEN_TYPE))

    assert client.post(REFRESH).status_code == 401


def test_a_token_naming_somebody_elses_session_is_refused(client: TestClient, rows: Rows, ada: User, gus: User) -> None:
    settings = get_settings()
    row = keep(rows, user_session(gus))
    swapped = encode(
        claims(token(row, ACCESS_TOKEN_TYPE)) | {"sub": str(ada.id)}, settings.jwt_secret_token, settings.jwt_algorithm
    )

    assert client.get(ME, headers=bearer(swapped)).status_code == 401


def test_logout_revokes_the_session_and_clears_the_cookie(
    client: TestClient, session: MagicMock, rows: Rows, ada: User
) -> None:
    row = stored(rows, log_in(client, session, ada))

    response = client.post(LOGOUT)

    assert response.status_code == 204
    assert response.headers["set-cookie"].startswith(f'{REFRESH_COOKIE}=""')
    assert "Max-Age=0" in response.headers["set-cookie"]
    assert REFRESH_COOKIE not in client.cookies
    assert row.is_expired is True and row.date_revoked is not None and row.date_expired == row.date_revoked
    assert client.post(REFRESH).status_code == 401


def test_logout_without_a_cookie_still_answers(client: TestClient) -> None:
    assert client.post(LOGOUT).status_code == 204


def test_login_and_refresh_say_when_the_session_ends(client: TestClient, session: MagicMock, rows: Rows, ada: User) -> None:
    response = log_in(client, session, ada)
    row = stored(rows, response)

    assert datetime.fromisoformat(response.headers["X-Session-Expires"]) == row.date_last_used + timedelta(hours=1)

    remembered = keep(rows, user_session(ada, remember=True, age=timedelta(days=2), idle=timedelta(days=1)))
    plant(client, token(remembered, REFRESH_TOKEN_TYPE))

    assert datetime.fromisoformat(client.post(REFRESH).headers["X-Session-Expires"]) == remembered.date_expires


def test_any_request_counts_as_use_and_moves_the_session_end(
    client: TestClient, session: MagicMock, rows: Rows, ada: User
) -> None:
    row = keep(rows, user_session(ada, age=timedelta(minutes=40), idle=timedelta(minutes=40)))
    before = datetime.now(UTC).replace(microsecond=0)

    response = client.get(ME, headers=bearer(token(row, ACCESS_TOKEN_TYPE)))

    assert response.status_code == 200
    assert row.date_last_used >= before
    session.commit.assert_awaited_once()
    assert datetime.fromisoformat(response.headers["X-Session-Expires"]) == row.date_last_used + timedelta(hours=1)


def test_a_request_within_a_minute_of_the_last_writes_nothing(
    client: TestClient, session: MagicMock, rows: Rows, ada: User
) -> None:
    row = keep(rows, user_session(ada, idle=timedelta(seconds=20)))
    used = row.date_last_used

    assert client.get(ME, headers=bearer(token(row, ACCESS_TOKEN_TYPE))).status_code == 200
    assert row.date_last_used == used
    session.commit.assert_not_awaited()
