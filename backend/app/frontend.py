"""Serves the built React app (frontend/dist) next to the API, so the whole site has one address.

Enabled with FRONTEND_DIST (the Docker image sets it). Routes:
- /assets/*   hashed JS/CSS files (cached for a year; their names change on every build)
- /<file>     other files in dist, e.g. /favicon.svg
- anything else that is not /api: index.html, and React Router shows the page
Unknown /api paths still answer with a JSON 404, never with the web page.
"""

from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.api.router import API_PREFIX


def mount_frontend(app: FastAPI, dist: Path) -> None:
    root = dist.resolve()
    index = root / "index.html"
    if not index.is_file():
        raise RuntimeError(f"FRONTEND_DIST has no index.html: {root}")
    if (root / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=root / "assets"), name="assets")
    api = API_PREFIX.strip("/")

    @app.get("/{path:path}", include_in_schema=False)
    def web_app(path: str) -> FileResponse:
        if path == api or path.startswith(f"{api}/"):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
        if path:
            candidate = (root / path).resolve()
            # Only files inside dist: "../backend/.env" and similar never leave the folder.
            if candidate.is_relative_to(root) and candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(index, media_type="text/html")
