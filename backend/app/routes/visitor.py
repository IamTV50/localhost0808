from fastapi import APIRouter, Request

from app.dto.visitor import VisitorRead
from app.services import visitor as visitor_service

router = APIRouter(prefix="/visitor", tags=["visitor"])


@router.get("", response_model=VisitorRead)
async def visitor(request: Request) -> VisitorRead:
    return VisitorRead(ip=visitor_service.client_ip(request))
