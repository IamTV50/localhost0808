"""FastAPI dependencies shared by routers. Carries no router of its own."""

import logging
from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.lib.db import SessionDep
from app.models import RoleId, User, UserSession
from app.services import auth as auth_service
from app.services import sessions as session_service
from app.utils.token import TokenError

logger = logging.getLogger(__name__)

# HTTPBearer rather than OAuth2PasswordBearer because login takes a JSON body, not a form.
bearer_scheme = HTTPBearer(description="Access token from POST /api/auth/login")

BearerDep = Annotated[HTTPAuthorizationCredentials, Depends(bearer_scheme)]

# When the session ends if nothing touches it again. The page cannot work this out from the access token, which is not the session.
SESSION_EXPIRES_HEADER = "X-Session-Expires"


def announce_session_end(response: Response, row: UserSession) -> None:
    """Only reaches an answer FastAPI builds from a model: a route returning its own `Response`, like every 204 here, drops it."""
    response.headers[SESSION_EXPIRES_HEADER] = session_service.deadline(row).isoformat()


async def get_current_session(session: SessionDep, credentials: BearerDep, response: Response) -> UserSession:
    try:
        row = await auth_service.session_from_token(session, credentials.credentials)
    except TokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    announce_session_end(response, row)

    return row


CurrentSessionDep = Annotated[UserSession, Depends(get_current_session)]


async def get_current_user(current: CurrentSessionDep) -> User:
    return current.user


CurrentUserDep = Annotated[User, Depends(get_current_user)]


async def get_admin_user(current_user: CurrentUserDep) -> User:
    """The role is read off the row `get_current_user` just loaded, not the token, so a changed role counts from the next request."""
    if current_user.role_id != RoleId.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="admins only")

    return current_user


AdminUserDep = Annotated[User, Depends(get_admin_user)]


async def storage_failed(_: Request, exc: Exception) -> JSONResponse:
    """Any route's answer when R2 does not cooperate. What it said goes to the log, not to the caller."""
    logger.error("storage failed: %s", exc)

    return JSONResponse(
        {"detail": "storage is not answering, try again later"},
        status_code=status.HTTP_502_BAD_GATEWAY,
        headers={"Cache-Control": "no-store"},
    )
