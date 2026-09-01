from fastapi import APIRouter, HTTPException, status

from app.dto.users import UserCreate, UserRead
from app.lib.db import SessionDep
from app.routes.dependencies import CurrentUserDep
from app.services import users as user_service

router = APIRouter(prefix="/users", tags=["users"])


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
