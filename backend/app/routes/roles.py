from fastapi import APIRouter

from app.dto.errors import errors
from app.dto.roles import RoleRead
from app.lib.db import SessionDep
from app.routes.dependencies import AdminUserDep
from app.services import roles as role_service

router = APIRouter(prefix="/roles", tags=["roles"], responses=errors(401))


@router.get("", response_model=list[RoleRead], responses=errors(403))
async def list_roles(current_user: AdminUserDep, session: SessionDep) -> list[RoleRead]:
    return [RoleRead.model_validate(role) for role in await role_service.list_all(session)]
