# CHRONOS – Developer Setup

How to run CHRONOS on your own computer: PostgreSQL, the FastAPI backend and the React
frontend, plus tests, demo data, backups and performance checks.

Commands are shown for **Windows PowerShell** (run them from the project folder, e.g.
`D:\chronos`). On macOS/Linux use the bash form where one is given.

---

## 1. Requirements

| Tool | Version | Check with |
| --- | --- | --- |
| Python | 3.14 | `python --version` |
| Node.js | 22.12 or newer (tested with 24) | `node --version` |
| Docker Desktop | any recent version (runs PostgreSQL 16) | `docker --version` |
| Git | any | `git --version` |

A native PostgreSQL 16 works too; then skip the Docker step and point `DATABASE_URL` at it.

---

## 2. Settings (`backend/.env`)

```powershell
Copy-Item backend\.env.example backend\.env
```

Open `backend/.env` and replace the placeholders:

1. `POSTGRES_PASSWORD`: a long random password. Use the **same** password inside
   `DATABASE_URL` and `TEST_DATABASE_URL`.
2. `SECRET_KEY`: generate one with
   `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
3. Keep `127.0.0.1` (not `localhost`) in the database URLs. On Windows `localhost` tries IPv6
   first and every connection waits 10 seconds.
4. Keep `COOKIE_SECURE=false` for `http://localhost`. It **must** be `true` in production.

`backend/.env` is git-ignored. Never commit it, and never put secrets in the frontend.

---

## 3. Start PostgreSQL

```powershell
docker compose --env-file backend/.env up -d
docker ps          # chronos-db should be "healthy"
```

The first start also creates the `chronos_test` database that the tests use. The data lives in
the Docker volume `chronos_pgdata`, so it survives restarts. Stop the database with
`docker compose --env-file backend/.env stop`.

---

## 4. Backend: install and migrate

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python -m pip install -r backend\requirements.txt
backend\.venv\Scripts\alembic -c backend\alembic.ini upgrade head
```

(bash: `python3 -m venv backend/.venv`, `backend/.venv/bin/python …`, `backend/.venv/bin/alembic …`.)

Run the migration command again after every `git pull` that adds a migration.

---

## 5. The first accounts

CHRONOS starts **empty**. Pick one way to create the first Administrator:

- **First-run setup screen (normal way):** start the app (section 6) and open
  http://localhost:5173. The sign-in page sends you to **First-run setup**, where you create the
  Administrator. The screen closes for good once any account exists.
- **Terminal:** `backend\.venv\Scripts\python -m backend.scripts.create_admin`. The password is
  typed twice and never shown.

The Administrator then:

1. adds departments and academic sessions such as Fall 2026 (Academic Data → Departments,
   Sessions),
2. creates Department Head accounts (**Users** page),
3. adds teachers with an email and an optional first password (Academic Data → Teachers), or
   imports everything from Excel (**Excel Import**). Imported teachers get their password on
   the Users page (**Set password**),
4. adds rooms, courses (with teacher, classes per week and lab), students and enrollments.

### Optional demo data (development only)

```powershell
backend\.venv\Scripts\python -m backend.scripts.seed
```

The seed refuses to run when `ENV=production` and only works on an empty database. It loads 3
departments (all demo people and courses are in Software Engineering), 120 students, 7 courses (SE-361 theory and SE-361L lab share one teacher),
6 rooms, 2 sessions (Fall 2026, Spring 2027), enrollments and these demo accounts:

| Role | Email |
| --- | --- |
| Administrator | `admin@usindh.edu.pk` |
| Department Head (Software Engineering) | `hod.cs@usindh.edu.pk` |
| Teacher T-001 Dr. Rabia Abro | `rabia.abro@usindh.edu.pk` |
| Teacher T-002 Engr. Imran Chandio | `imran.chandio@usindh.edu.pk` |
| Teacher T-003 Dr. Sana Memon | `sana.memon@usindh.edu.pk` |
| Teacher T-004 Ms. Hina Soomro | `hina.soomro@usindh.edu.pk` |
| Teacher T-005 Mr. Zeeshan Leghari | `zeeshan.leghari@usindh.edu.pk` |
| Teacher T-006 Ms. Nida Rajput | `nida.rajput@usindh.edu.pk` |

**Passwords are random.** The seed prints each one **once** in the terminal; nothing is saved
to disk. Copy them when you run it. If you lose one, sign in as the Administrator and use
**Users → Set password**.

Students have no accounts. They open http://localhost:5173/timetables without signing in.

---

## 6. Run backend and frontend together

Two terminals:

```powershell
# Terminal 1 – API on http://127.0.0.1:8000 (docs at /api/docs in development)
backend\.venv\Scripts\python -m uvicorn backend.app.main:app --reload --host 127.0.0.1 --port 8000
```

```powershell
# Terminal 2 – web app on http://localhost:5173
cd frontend
npm install                     # first time only
Copy-Item .env.example .env     # first time only: VITE_API_BASE_URL=/api
npm run dev
```

Open http://localhost:5173. The browser only talks to the Vite server, which forwards `/api` to
the backend (`server.proxy` in `frontend/vite.config.ts`), so the session cookie is first-party
on localhost.

`npm run dev:mock` runs the frontend alone against the built-in mock API (no backend needed;
see `frontend/README.md` for its demo logins).

---

## 7. Tests and checks

Run all of them before every commit:

```powershell
# Backend (uses the separate chronos_test database; it is rebuilt on every run)
backend\.venv\Scripts\ruff check backend tests
backend\.venv\Scripts\ruff format --check backend tests
backend\.venv\Scripts\python -m pytest

# Dependency audits (no high or critical issues allowed)
backend\.venv\Scripts\python -m pip_audit -r backend\requirements.txt
cd frontend; npm audit --omit=dev; cd ..

# Frontend
cd frontend
npm run lint
npm run test
npm run build
```

The pytest suite includes the security audit (`tests/test_security_audit.py`: every route has
a login, role and CSRF check), the N+1 query checks (`tests/test_performance.py`) and the timing
targets for generation, import and export.

---

## 8. Backups (NFR-09)

`backend/scripts/backup.ps1` (Windows) and `backend/scripts/backup.sh` (Linux/macOS, Git Bash):

- run `pg_dump` (custom format) inside the `chronos-db` container, or with `-Local` /
  `CHRONOS_BACKUP_LOCAL=1` against a native PostgreSQL,
- verify every backup with `pg_restore --list` and a size check,
- keep the newest **7 daily** backups in `backups/daily` and **4 weekly** backups in
  `backups/weekly`,
- log every run to `backups/backup.log` and exit with code 1 on failure.

`backups/` is git-ignored. Run once by hand:

```powershell
powershell -ExecutionPolicy Bypass -File backend\scripts\backup.ps1
```

Schedule it daily at 02:15 (Windows Task Scheduler):

```powershell
schtasks /Create /SC DAILY /ST 02:15 /TN "CHRONOS backup" /TR "powershell -NoProfile -ExecutionPolicy Bypass -File D:\chronos\backend\scripts\backup.ps1"
```

Linux cron: `15 2 * * * /srv/chronos/backend/scripts/backup.sh`

**Restore** a backup into an empty database:

```powershell
docker exec chronos-db createdb -U chronos chronos_restored
docker cp backups\daily\chronos_2026-11-27_0215.dump chronos-db:/tmp/restore.dump
docker exec chronos-db pg_restore -U chronos -d chronos_restored --no-owner /tmp/restore.dump
```

Then point `DATABASE_URL` at `chronos_restored` (or restore into `chronos` after dropping and
recreating it while the backend is stopped). A full restore of the demo data takes a few
seconds, well inside the 4-hour recovery target. Copy the backup folder to another disk or
machine regularly: a backup on the same disk does not survive a disk failure.

---

## 9. Performance check (NFR-01 – NFR-06)

`backend/scripts/benchmark.py` measures the SRS targets through the real HTTP API with an
NFR-02-sized dataset (500 students, 50 teachers, 30 rooms, 100 courses, a 5,680-record Excel
import, and 100 concurrent users). It **only runs on an empty database** and creates its own
accounts, so use a throwaway database:

```powershell
docker exec chronos-db createdb -U chronos chronos_perf
$env:DATABASE_URL = "postgresql+psycopg://chronos:<password>@127.0.0.1:5432/chronos_perf"
backend\.venv\Scripts\alembic -c backend\alembic.ini upgrade head
backend\.venv\Scripts\python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --workers 4 --no-access-log
# second terminal:
backend\.venv\Scripts\python -m backend.scripts.benchmark --base-url http://127.0.0.1:8000/api
# afterwards:
docker exec chronos-db dropdb -U chronos chronos_perf
```

`--think 0` turns the 100-user test into a stress test without pauses between clicks.

---

## 10. Production notes

- `ENV=production`, `COOKIE_SECURE=true`, a new `SECRET_KEY`, and `FRONTEND_ORIGIN` set to the
  real https:// address. API docs are switched off and HSTS is sent automatically.
- Serve everything over **HTTPS (TLS 1.2+)** behind one reverse proxy (e.g. nginx or IIS) that
  redirects HTTP to HTTPS (NFR-20). Build the frontend with `VITE_API_BASE_URL=/api` and let
  the proxy send `/api` to the backend.
- Run the backend with several workers, e.g.
  `uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --workers 4 --proxy-headers`.
  Keep `workers x DB_POOL_SIZE` below PostgreSQL's `max_connections` (100): 4 x 20 = 80.
- Schedule the daily backup (section 8) and copy backups off the server.
