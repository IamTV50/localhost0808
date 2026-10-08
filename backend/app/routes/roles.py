from fastapi import APIRouter

from app.dto.roles import RoleRead
from app.lib.db import SessionDep
from app.routes.dependencies import AdminUserDep
from app.services import roles as role_service

router = APIRouter(prefix="/roles", tags=["roles"])


@router.get("", response_model=list[RoleRead])
async def list_roles(current_user: AdminUserDep, session: SessionDep) -> list[RoleRead]:
    return [RoleRead.model_validate(role) for role in await role_service.list_all(session)]
