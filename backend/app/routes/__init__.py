"""Every router in this package is mounted here, and only here."""

from fastapi import APIRouter

from app.routes import health

api_router = APIRouter()

api_router.include_router(health.router)
