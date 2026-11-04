from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.dto.auth import LoginRequest, TokenResponse
from app.dto.errors import errors
from app.dto.users import UserRead
from app.lib.db import SessionDep
from app.routes.dependencies import CurrentUserDep
from app.services import auth as auth_service
from app.services import rate_limit as rate_limit_service
from app.services import visitor as visitor_service

router = APIRouter(prefix="/auth", tags=["auth"])


async def limit_login(request: Request) -> None:
    try:
        await rate_limit_service.hit(rate_limit_service.LOGIN, "login", visitor_service.client_ip(request))
    except rate_limit_service.RateLimited as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="too many attempts, try again later",
            headers={"Retry-After": str(exc.retry_after)},
        ) from exc


@router.post(
    "/login", response_model=TokenResponse, responses=errors(400, 401, 429), dependencies=[Depends(limit_login)]
)
async def login(payload: LoginRequest, session: SessionDep) -> TokenResponse:
    if not payload.username or not payload.password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="username and password are required",
        )
    if len(payload.username) < 3 or len(payload.password) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="username and/or password is too short",
        )
    if len(payload.username) > 64 or len(payload.password) > 128:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="username and/or password is too long",
        )

    user = await auth_service.authenticate(session, payload.username, payload.password)

    # One message for both an unknown username and a wrong password.
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token, expires_in = auth_service.create_access_token(user)

    return TokenResponse(access_token=token, expires_in=expires_in)


@router.get("/me", response_model=UserRead, responses=errors(401))
async def me(current_user: CurrentUserDep) -> UserRead:
    return UserRead.model_validate(current_user)
