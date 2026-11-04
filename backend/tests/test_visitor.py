import pytest
from fastapi.testclient import TestClient

from app.config import get_settings


def test_answers_with_the_peer_address(client: TestClient) -> None:
    response = client.get("/api/visitor", headers={"CF-Connecting-IP": "203.0.113.7"})

    assert response.json() == {"ip": "testclient"}


def test_behind_cloudflare_it_reads_cf_connecting_ip(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "behind_cloudflare", True)

    response = client.get("/api/visitor", headers={"CF-Connecting-IP": "203.0.113.7"})

    assert response.json() == {"ip": "203.0.113.7"}
