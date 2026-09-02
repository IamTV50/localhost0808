import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, status

from app.dto.users import (
    PAGE_DEFAULT,
    PAGE_MAX,
    PasswordUpdate,
    UserCreate,
    UserDelete,
    UsernameUpdate,
    UserPage,
    UserRead,
    UserSummary,
)
from app.lib.db import SessionDep
from app.routes.dependencies import CurrentUserDep
from app.services import users as user_service
from app.utils.cursor import CursorError

router = APIRouter(prefix="/users", tags=["users"])


def not_yours() -> HTTPException:
    """There are no roles, so nobody edits anybody else. This is the route that grows an admin check when they arrive."""
    return HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="you can only change your own account",
    )


@router.get("", response_model=UserPage)
async def list_users(
    current_user: CurrentUserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=PAGE_MAX)] = PAGE_DEFAULT,
    cursor: str | None = None,
) -> UserPage:
    """Every signed-in user sees the whole list; there are no roles yet, so the admin screens are UI only."""
    try:
        users, next_cursor = await user_service.page(session, limit, cursor)
    except CursorError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="invalid cursor",
        ) from exc

    return UserPage(
        items=[UserSummary.model_validate(user) for user in users],
        next_cursor=next_cursor,
    )


@router.post("/register", response_model=UserRead, status_code=status.HTTP_201_CREATED)
async def register(payload: UserCreate, current_user: CurrentUserDep, session: SessionDep) -> UserRead:
    """Any signed-in user may add another; there are no roles yet. An empty database has no way in at all - see docs/auth.md."""
    try:
        user = await user_service.create(session, payload)
    except user_service.UsernameTaken as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="username already taken",
        ) from exc

    return UserRead.model_validate(user)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def delete_users(payload: UserDelete, current_user: CurrentUserDep, session: SessionDep) -> Response:
    """Refusing the caller is also what keeps the last account alive: whoever asks is not in the set, so the table cannot empty."""
    if current_user.id in payload.ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="you cannot delete yourself",
        )

    try:
        await user_service.delete_many(session, payload.ids)
    except user_service.UnknownUsers as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="one of those users no longer exists",
        ) from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{user_id}", response_model=UserSummary)
async def read_user(user_id: uuid.UUID, current_user: CurrentUserDep, session: SessionDep) -> UserSummary:
    user = await user_service.get_by_id(session, user_id)

    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="user not found")

    return UserSummary.model_validate(user)


@router.patch("/{user_id}", response_model=UserRead)
async def rename_user(
    user_id: uuid.UUID, payload: UsernameUpdate, current_user: CurrentUserDep, session: SessionDep
) -> UserRead:
    if user_id != current_user.id:
        raise not_yours()

    try:
        user = await user_service.rename(session, current_user, payload.username)
    except user_service.UsernameTaken as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="username already taken",
        ) from exc

    return UserRead.model_validate(user)


@router.patch("/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    user_id: uuid.UUID, payload: PasswordUpdate, current_user: CurrentUserDep, session: SessionDep
) -> Response:
    """The token is stateless, so a token issued before this call keeps working until it expires - see docs/auth.md."""
    if user_id != current_user.id:
        raise not_yours()

    try:
        await user_service.change_password(
            session, current_user, payload.current_password, payload.new_password
        )
    except user_service.WrongPassword as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="current password is wrong",
        ) from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)
