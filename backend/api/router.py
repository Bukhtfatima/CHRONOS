"""Combines every router under the /api prefix."""

from fastapi import APIRouter

from backend.app.routers import (
    academic,
    auth,
    availability,
    health,
    imports,
    public,
    review,
    timetables,
    users,
)

API_PREFIX = "/api"

api_router = APIRouter(prefix=API_PREFIX)
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(users.password_router)
api_router.include_router(users.router)
for academic_router in academic.routers:
    api_router.include_router(academic_router)
api_router.include_router(availability.router)
api_router.include_router(imports.router)
api_router.include_router(timetables.router)
for review_router in review.routers:
    api_router.include_router(review_router)
api_router.include_router(public.router)
