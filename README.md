# CHRONOS

Smart Examination and Class Timetable Management System for a university department.

University of Sindh · Faculty of Engineering and Technology · BS Software Engineering ·
Software Construction and Development.

| Folder | Contents |
| --- | --- |
| `frontend/` | React (Vite + TypeScript) web app – see [frontend/README.md](frontend/README.md) |
| `backend/` | Python FastAPI API with PostgreSQL, Alembic migrations and scripts |
| `tests/` | Backend tests (pytest) |
| `docs/` | Requirements (SRS), screen designs and the [developer setup guide](docs/developer_setup/README.md) |

## Getting started

Follow [docs/developer_setup/README.md](docs/developer_setup/README.md): requirements,
PostgreSQL in Docker, migrations, first-run setup or demo data, running the backend and
frontend together, tests, backups and the performance check.

Frontend only, with the built-in mock API:

```bash
cd frontend
npm install
npm run dev:mock
```

Open http://localhost:5173.
