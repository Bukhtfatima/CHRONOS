"""Combines every router under the /api prefix."""

from fastapi import APIRouter

from backend.app.routers import health

API_PREFIX = "/api"

api_router = APIRouter(prefix=API_PREFIX)
api_router.include_router(health.router)
