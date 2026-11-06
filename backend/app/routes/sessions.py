import uuid

from fastapi import APIRouter, HTTPException, Response, status

from app.dto.errors import errors
from app.dto.sessions import SessionRead
from app.lib.db import SessionDep
from app.models import RoleId
from app.routes.dependencies import CurrentSessionDep
from app.services import sessions as session_service
from app.services import users as user_service

router = APIRouter(prefix="/users/{user_id}/sessions", tags=["sessions"], responses=errors(401))


def no_such_user() -> HTTPException:
    """Somebody else's account answers as a missing one does, as `GET /api/users/{user_id}` does."""
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="user not found")


@router.get("", response_model=list[SessionRead], responses=errors(404))
async def list_sessions(user_id: uuid.UUID, current: CurrentSessionDep, session: SessionDep) -> list[SessionRead]:
    """Your own only, admins included."""
    if user_id != current.user_id:
        raise no_such_user()

    rows = await session_service.list_live(session, user_id)

    return [SessionRead.model_validate(row).model_copy(update={"current": row.id == current.id}) for row in rows]


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT, responses=errors(404))
async def revoke_session(
    user_id: uuid.UUID, session_id: uuid.UUID, current: CurrentSessionDep, session: SessionDep
) -> Response:
    if user_id != current.user_id:
        raise no_such_user()

    row = await session_service.get(session, session_id)

    if row is None or row.user_id != user_id or not session_service.is_live(row, session_service.now()):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="session not found")

    await session_service.revoke(session, row)

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT, responses=errors(403, 404))
async def revoke_sessions(
    user_id: uuid.UUID, current: CurrentSessionDep, session: SessionDep, keep_current: bool = False
) -> Response:
    """Your own, or anybody's for an admin. `keep_current` only ever spares the session the request came in on."""
    if user_id != current.user_id:
        if current.user.role_id != RoleId.ADMIN:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="you can only change your own account")

        if await user_service.get_by_id(session, user_id) is None:
            raise no_such_user()

    await session_service.revoke_all(session, user_id, keep=current.id if keep_current else None)
    await session.commit()

    return Response(status_code=status.HTTP_204_NO_CONTENT)
