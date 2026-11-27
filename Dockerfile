# CHRONOS – one image for the whole site: the React app and the FastAPI API on one address.
#   docker build -t chronos .
#   docker run -p 8000:8000 -e DATABASE_URL=... -e SECRET_KEY=... chronos
# Render builds this file automatically (render.yaml).

# ---- 1. Build the React app -------------------------------------------------------------------
FROM node:22-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# Same origin: the browser calls /api on the address it loaded the page from.
ENV VITE_API_BASE_URL=/api
RUN npm run build

# ---- 2. Python API that also serves the built app ---------------------------------------------
FROM python:3.14-slim AS app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app

COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt

COPY backend/ backend/
COPY --from=frontend /app/frontend/dist frontend/dist

# Never run as root.
RUN useradd --create-home --uid 10001 chronos && chown -R chronos /app
USER chronos

ENV ENV=production \
    COOKIE_SECURE=true \
    FRONTEND_DIST=/app/frontend/dist \
    PORT=8000
EXPOSE 8000

# Migrations (and demo data in DEMO_MODE), then the server. The hosting proxy terminates HTTPS,
# so trust its X-Forwarded-* headers for the real client IP (rate limits) and the https scheme.
CMD ["sh", "-c", "python -m backend.scripts.prepare && exec uvicorn backend.app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*' --no-access-log"]
