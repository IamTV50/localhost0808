import uuid
from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from app.models import User, UserSession
from tests.data import Rows, SignIn, result, user_session


def sessions_of(user: User) -> str:
    return f"/api/users/{user.id}/sessions"


def keep(rows: Rows, row: UserSession) -> UserSession:
    rows[(UserSession, row.id)] = row

    return row


def revoking(session: MagicMock) -> list[str]:
    """Every revoking UPDATE the request ran, as SQL."""
    return [
        str(call.args[0])
        for call in session.execute.await_args_list
        if str(call.args[0]).startswith("UPDATE sessions SET is_expired") and "date_revoked" in str(call.args[0])
    ]


def test_lists_your_live_sessions_and_marks_this_one(
    client: TestClient, session: MagicMock, rows: Rows, sign_in: SignIn, gus: User
) -> None:
    current = sign_in(gus)
    other = keep(rows, user_session(gus, idle=timedelta(minutes=5), remember=True))
    session.execute.return_value = result(current, other)

    response = client.get(sessions_of(gus))

    assert response.status_code == 200
    assert [(one["id"], one["current"], one["remember"]) for one in response.json()] == [
        (str(current.id), True, False),
        (str(other.id), False, True),
    ]
    assert response.json()[0]["user_agent"] == current.user_agent
    assert "sessions.is_expired" in str(session.execute.await_args.args[0])


def test_somebody_elses_sessions_read_as_a_missing_user_even_for_an_admin(
    client: TestClient, sign_in: SignIn, ada: User, gus: User
) -> None:
    sign_in(ada)

    response = client.get(sessions_of(gus))

    assert response.status_code == 404
    assert response.json() == {"detail": "user not found"}


def test_revokes_one_session_and_leaves_the_rest(
    client: TestClient, session: MagicMock, rows: Rows, sign_in: SignIn, gus: User
) -> None:
    current = sign_in(gus)
    other = keep(rows, user_session(gus))

    response = client.delete(f"{sessions_of(gus)}/{other.id}")

    assert response.status_code == 204
    assert other.is_expired is True and other.date_revoked is not None and other.date_expired == other.date_revoked
    assert current.is_expired is False
    session.commit.assert_awaited_once()
    assert client.get("/api/auth/me").status_code == 200


def test_revoking_somebody_elses_session_is_a_404(client: TestClient, rows: Rows, sign_in: SignIn, ada: User, gus: User) -> None:
    sign_in(gus)
    theirs = keep(rows, user_session(ada))

    response = client.delete(f"{sessions_of(gus)}/{theirs.id}")

    assert response.status_code == 404
    assert response.json() == {"detail": "session not found"}
    assert theirs.is_expired is False


def test_revoking_an_ended_or_missing_session_is_a_404(client: TestClient, rows: Rows, sign_in: SignIn, gus: User) -> None:
    sign_in(gus)
    now = datetime.now(UTC)
    ended = keep(rows, user_session(gus, is_expired=True, date_expired=now))

    assert client.delete(f"{sessions_of(gus)}/{ended.id}").status_code == 404
    assert ended.date_revoked is None
    assert client.delete(f"{sessions_of(gus)}/{uuid.uuid4()}").status_code == 404


def test_revoke_all_ends_this_session_too(client: TestClient, session: MagicMock, sign_in: SignIn, gus: User) -> None:
    sign_in(gus)

    response = client.delete(sessions_of(gus))

    assert response.status_code == 204
    [statement] = revoking(session)
    assert "sessions.id !=" not in statement
    session.commit.assert_awaited_once()


def test_revoke_all_others_spares_the_session_it_came_in_on(
    client: TestClient, session: MagicMock, sign_in: SignIn, gus: User
) -> None:
    current = sign_in(gus)

    response = client.delete(sessions_of(gus), params={"keep_current": True})

    assert response.status_code == 204
    [call] = [call for call in session.execute.await_args_list if str(call.args[0]) in revoking(session)]
    assert "sessions.id !=" in str(call.args[0])
    assert current.id in call.args[0].compile().params.values()


def test_an_admin_revokes_anybodys_sessions(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, gus: User) -> None:
    sign_in(ada)

    response = client.delete(sessions_of(gus), params={"keep_current": True})

    assert response.status_code == 204
    [call] = [call for call in session.execute.await_args_list if str(call.args[0]) in revoking(session)]
    assert gus.id in call.args[0].compile().params.values()


def test_an_admin_revoking_a_missing_users_sessions_is_a_404(client: TestClient, session: MagicMock, sign_in: SignIn, ada: User) -> None:
    sign_in(ada)

    response = client.delete(f"/api/users/{uuid.uuid4()}/sessions")

    assert response.status_code == 404
    assert revoking(session) == []


def test_a_guest_cannot_revoke_somebody_elses_sessions(
    client: TestClient, session: MagicMock, sign_in: SignIn, ada: User, gus: User
) -> None:
    sign_in(gus)

    response = client.delete(sessions_of(ada))

    assert response.status_code == 403
    assert response.json() == {"detail": "you can only change your own account"}
    assert revoking(session) == []


def test_sessions_need_a_token(client: TestClient, gus: User) -> None:
    assert client.get(sessions_of(gus)).status_code == 401
