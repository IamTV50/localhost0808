from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.data import PASSWORD, dropped


def test_health_is_ok(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_db_is_ok_when_the_query_runs(client: TestClient, session: MagicMock) -> None:
    response = client.get("/api/health/db")

    assert response.status_code == 200
    session.execute.assert_awaited_once()


def test_health_db_is_a_503_when_the_database_is_unreachable(client: TestClient, session: MagicMock) -> None:
    session.execute.side_effect = dropped()

    response = client.get("/api/health/db")

    assert response.status_code == 503
    assert response.json() == {"detail": "database unreachable"}


@pytest.mark.usefixtures("client")
def test_an_unreachable_database_anywhere_else_is_a_500(session: MagicMock) -> None:
    session.execute.side_effect = dropped()

    with TestClient(app, raise_server_exceptions=False) as failing:
        response = failing.post("/api/auth/login", json={"username": "ada", "password": PASSWORD})

    assert response.status_code == 500
