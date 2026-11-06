"""FastAPI dependencies shared by routers. Carries no router of its own."""

from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.lib.db import SessionDep
from app.models import RoleId, User, UserSession
from app.services import auth as auth_service
from app.utils.token import TokenError

# HTTPBearer rather than OAuth2PasswordBearer because login takes a JSON body, not a form.
bearer_scheme = HTTPBearer(description="Access token from POST /api/auth/login")

BearerDep = Annotated[HTTPAuthorizationCredentials, Depends(bearer_scheme)]


async def get_current_session(session: SessionDep, credentials: BearerDep) -> UserSession:
    try:
        return await auth_service.session_from_token(session, credentials.credentials)
    except TokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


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
