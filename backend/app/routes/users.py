import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, status

from app.dto.errors import errors
from app.dto.users import (
    PAGE_DEFAULT,
    PAGE_MAX,
    PasswordReset,
    PasswordUpdate,
    RoleUpdate,
    UserCreate,
    UserDelete,
    UserListItem,
    UsernameUpdate,
    UserPage,
    UserRead,
    UserSummary,
)
from app.lib.db import SessionDep
from app.models import RoleId
from app.routes.dependencies import AdminUserDep, CurrentUserDep
from app.services import users as user_service
from app.utils.cursor import CursorError

router = APIRouter(prefix="/users", tags=["users"], responses=errors(401))


def not_yours() -> HTTPException:
    """Refused before any lookup, so it says nothing about whether the id exists."""
    return HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="you can only change your own account",
    )


def not_found() -> HTTPException:
    """Someone else's account answers exactly as a missing one does, so an id cannot be probed."""
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="user not found")


def unknown_role() -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="unknown role")


@router.get("", response_model=UserPage, responses=errors(400, 403))
async def list_users(
    current_user: AdminUserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=PAGE_MAX)] = PAGE_DEFAULT,
    cursor: str | None = None,
) -> UserPage:
    try:
        users, next_cursor = await user_service.page(session, limit, cursor)
    except CursorError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="invalid cursor",
        ) from exc

    return UserPage(
        items=[
            UserListItem.model_validate(UserSummary.model_validate(user).model_dump() | {"active": active})
            for user, active in users
        ],
        next_cursor=next_cursor,
    )


@router.post(
    "/register", response_model=UserRead, status_code=status.HTTP_201_CREATED, responses=errors(400, 403, 409)
)
async def register(payload: UserCreate, current_user: AdminUserDep, session: SessionDep) -> UserRead:
    """Only an admin adds accounts. An empty database has no way in at all - see docs/auth.md."""
    try:
        user = await user_service.create(session, payload)
    except user_service.UsernameTaken as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="username already taken",
        ) from exc
    except user_service.UnknownRole as exc:
        raise unknown_role() from exc

    return UserRead.model_validate(user)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT, responses=errors(400, 403))
async def delete_users(payload: UserDelete, current_user: AdminUserDep, session: SessionDep) -> Response:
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


@router.patch("/{user_id}/role", response_model=UserSummary, responses=errors(400, 403, 404))
async def change_role(
    user_id: uuid.UUID, payload: RoleUpdate, current_user: AdminUserDep, session: SessionDep
) -> UserSummary:
    """Refusing the caller is also what keeps an admin alive: whoever asks is one, and nobody can demote themselves."""
    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="you cannot change your own role",
        )

    user = await user_service.get_by_id(session, user_id)

    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="user not found")

    try:
        user = await user_service.change_role(session, user, payload.role_id)
    except user_service.UnknownRole as exc:
        raise unknown_role() from exc

    return UserSummary.model_validate(user)


@router.get("/{user_id}", response_model=UserSummary, responses=errors(404))
async def read_user(user_id: uuid.UUID, current_user: CurrentUserDep) -> UserSummary:
    """Your own account only, admins included: the users list already hands an admin every row it needs."""
    if user_id != current_user.id:
        raise not_found()

    return UserSummary.model_validate(current_user)


@router.patch("/{user_id}", response_model=UserRead, responses=errors(403, 404, 409))
async def rename_user(
    user_id: uuid.UUID, payload: UsernameUpdate, current_user: CurrentUserDep, session: SessionDep
) -> UserRead:
    """Your own account, or anybody's for an admin."""
    if user_id == current_user.id:
        user = current_user
    elif current_user.role_id == RoleId.ADMIN:
        found = await user_service.get_by_id(session, user_id)

        if found is None:
            raise not_found()

        user = found
    else:
        raise not_yours()

    try:
        user = await user_service.rename(session, user, payload.username)
    except user_service.UsernameTaken as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="username already taken",
        ) from exc

    return UserRead.model_validate(user)


@router.patch("/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT, responses=errors(400, 403))
async def change_password(
    user_id: uuid.UUID, payload: PasswordUpdate, current_user: CurrentUserDep, session: SessionDep
) -> Response:
    """Ends every session of yours, this one included, so the next request from any of them is a 401 - see docs/auth.md."""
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


@router.patch("/{user_id}/password/reset", status_code=status.HTTP_204_NO_CONTENT, responses=errors(403, 404))
async def reset_password(
    user_id: uuid.UUID, payload: PasswordReset, current_user: AdminUserDep, session: SessionDep
) -> Response:
    """No current password: the admin does not know it, and hands the new one over. Every session of that user ends - see docs/auth.md."""
    user = await user_service.get_by_id(session, user_id)

    if user is None:
        raise not_found()

    await user_service.reset_password(session, user, payload.new_password)

    return Response(status_code=status.HTTP_204_NO_CONTENT)
