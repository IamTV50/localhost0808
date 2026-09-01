import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.dto.users import PAGE_DEFAULT, PAGE_MAX, UserCreate, UserPage, UserRead, UserSummary
from app.lib.db import SessionDep
from app.routes.dependencies import CurrentUserDep
from app.services import users as user_service
from app.utils.cursor import CursorError

router = APIRouter(prefix="/users", tags=["users"])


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


@router.get("/{user_id}", response_model=UserSummary)
async def read_user(user_id: uuid.UUID, current_user: CurrentUserDep, session: SessionDep) -> UserSummary:
    user = await user_service.get_by_id(session, user_id)

    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="user not found")

    return UserSummary.model_validate(user)
