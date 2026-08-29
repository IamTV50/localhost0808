from fastapi import APIRouter, HTTPException, status

from app.dto.user import UserCreate, UserRead
from app.lib.db import SessionDep
from app.services import user as user_service

router = APIRouter(prefix="/user", tags=["user"])


@router.post("/register", response_model=UserRead, status_code=status.HTTP_201_CREATED)
async def register(payload: UserCreate, session: SessionDep) -> UserRead:
    """Open to anyone, because the database starts empty and there is no other way in. See docs/auth.md."""
    try:
        user = await user_service.create(session, payload)
    except user_service.UsernameTaken as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="username already taken",
        ) from exc

    return UserRead.model_validate(user)
