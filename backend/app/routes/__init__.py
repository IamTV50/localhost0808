"""Every router in this package is mounted here, and only here."""

from fastapi import APIRouter

from app.routes import auth, health, user

api_router = APIRouter()

api_router.include_router(health.router)
api_router.include_router(user.router)
api_router.include_router(auth.router)
