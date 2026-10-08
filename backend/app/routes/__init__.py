"""Every router in this package is mounted here, and only here."""

from fastapi import APIRouter

from app.routes import auth, health, note, roles, users, visitor

api_router = APIRouter()

api_router.include_router(health.router)
api_router.include_router(users.router)
api_router.include_router(roles.router)
api_router.include_router(auth.router)
api_router.include_router(visitor.router)
api_router.include_router(note.router)
