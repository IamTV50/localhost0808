from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status

from app.dto.auth import LoginRequest, TokenResponse
from app.dto.errors import errors
from app.dto.users import UserRead
from app.lib.db import SessionDep
from app.routes.dependencies import SESSION_EXPIRES_HEADER, CurrentUserDep
from app.services import auth as auth_service
from app.services import rate_limit as rate_limit_service
from app.services import sessions as session_service
from app.services import visitor as visitor_service
from app.utils.token import TokenError

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE_PATH = "/api/auth"

# Optional so the spec does not make every caller name a cookie the browser sends on its own.
RefreshCookieDep = Annotated[str | None, Cookie(alias=auth_service.REFRESH_COOKIE)]


async def limit_login(request: Request) -> None:
    try:
        await rate_limit_service.hit(rate_limit_service.LOGIN, "login", visitor_service.client_ip(request))
    except rate_limit_service.RateLimited as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="too many attempts, try again later",
            headers={"Retry-After": str(exc.retry_after)},
        ) from exc


def hand_over(response: Response, issued: auth_service.Issued) -> None:
    """The refresh cookie, and when the session ends, on a login's or a refresh's answer."""
    response.headers[SESSION_EXPIRES_HEADER] = issued.session_ends.isoformat()
    # No max_age unless remembered: a browser-session cookie, so closing the browser ends the session whatever the row says.
    response.set_cookie(
        auth_service.REFRESH_COOKIE,
        issued.refresh_token,
        max_age=issued.cookie_max_age,
        path=REFRESH_COOKIE_PATH,
        secure=True,
        httponly=True,
        samesite="strict",
    )


@router.post(
    "/login", response_model=TokenResponse, responses=errors(400, 401, 429), dependencies=[Depends(limit_login)]
)
async def login(payload: LoginRequest, session: SessionDep, request: Request, response: Response) -> TokenResponse:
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

    row = await session_service.start(
        session,
        user,
        remember=payload.remember,
        user_agent=request.headers.get("user-agent"),
        ip=visitor_service.client_ip(request),
    )
    issued = auth_service.issue_tokens(row)
    hand_over(response, issued)

    return TokenResponse(access_token=issued.access_token, expires_in=issued.expires_in)


@router.post("/refresh", response_model=TokenResponse, responses=errors(401))
async def refresh(session: SessionDep, response: Response, refresh_token: RefreshCookieDep = None) -> TokenResponse:
    try:
        if refresh_token is None:
            raise TokenError("no refresh cookie")

        issued = await auth_service.refresh(session, refresh_token)
    except TokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid or expired token",
        ) from exc

    hand_over(response, issued)

    return TokenResponse(access_token=issued.access_token, expires_in=issued.expires_in)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(session: SessionDep, response: Response, refresh_token: RefreshCookieDep = None) -> None:
    if refresh_token is not None:
        await auth_service.logout(session, refresh_token)

    response.delete_cookie(
        auth_service.REFRESH_COOKIE,
        path=REFRESH_COOKIE_PATH,
        secure=True,
        httponly=True,
        samesite="strict",
    )


@router.get("/me", response_model=UserRead, responses=errors(401))
async def me(current_user: CurrentUserDep) -> UserRead:
    return UserRead.model_validate(current_user)
