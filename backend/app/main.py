"""CHRONOS FastAPI application.

Run from the project root:
    backend\\.venv\\Scripts\\uvicorn backend.app.main:app --reload --port 8000
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.api.router import API_PREFIX, api_router
from backend.config import Settings, get_settings
from backend.core.headers import SecurityHeadersMiddleware


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    docs_enabled = settings.is_development
    docs_url = f"{API_PREFIX}/docs" if docs_enabled else None

    app = FastAPI(
        title="CHRONOS API",
        version="0.1.0",
        description="Smart Examination and Class Timetable Management System",
        # Interactive docs only in development (project backend rules).
        docs_url=docs_url,
        redoc_url=None,
        openapi_url=f"{API_PREFIX}/openapi.json" if docs_enabled else None,
    )

    # Order matters: the last middleware added runs first.
    app.add_middleware(SecurityHeadersMiddleware, hsts=settings.is_production, docs_path=docs_url)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin],  # one exact origin, never "*"
        allow_credentials=True,  # the session cookie must be sent
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "X-CSRF-Token", "Accept"],
        expose_headers=["Content-Disposition"],
        max_age=600,
    )

    app.include_router(api_router)
    return app


app = create_app()
