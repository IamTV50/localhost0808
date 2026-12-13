"""Every router in this package is mounted here, and only here."""

from fastapi import APIRouter

from app.routes import auth, files, health, note, roles, series, sessions, shares, users, visitor

api_router = APIRouter()
# What lives outside /api: only the public file links.
root_router = APIRouter()

api_router.include_router(health.router)
api_router.include_router(users.router)
api_router.include_router(sessions.router)
api_router.include_router(roles.router)
api_router.include_router(auth.router)
api_router.include_router(visitor.router)
api_router.include_router(note.router)
api_router.include_router(series.router)
api_router.include_router(shares.router)
api_router.include_router(shares.stored)

root_router.include_router(files.router)
