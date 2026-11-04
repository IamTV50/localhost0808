from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from app.models import Role, RoleId, User
from tests.data import Rows, SignIn, result


def test_an_admin_lists_every_role(
    client: TestClient, session: MagicMock, rows: Rows, sign_in: SignIn, ada: User
) -> None:
    sign_in(ada)
    session.execute.return_value = result(rows[(Role, RoleId.ADMIN)], rows[(Role, RoleId.GUEST)])

    response = client.get("/api/roles")

    assert response.status_code == 200
    assert response.json() == [{"id": RoleId.ADMIN, "name": "admin"}, {"id": RoleId.GUEST, "name": "guest"}]


def test_a_guest_cannot_list_roles(client: TestClient, session: MagicMock, sign_in: SignIn, gus: User) -> None:
    sign_in(gus)

    response = client.get("/api/roles")

    assert response.status_code == 403
    assert response.json() == {"detail": "admins only"}
    session.execute.assert_not_awaited()
