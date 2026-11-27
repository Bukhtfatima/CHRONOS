"""Runs before the web server starts (Docker image): migrations, then demo data if wanted.

    python -m backend.scripts.prepare

1. `alembic upgrade head` – safe to run on every start.
2. With DEMO_MODE=true and no accounts yet: loads the demo data (scripts/demo.py).
Without DEMO_MODE the database stays empty and the first visitor sees first-run setup, so
create the Administrator right after the first deploy.
"""

import sys
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import func, select

from backend.app.models import User
from backend.config import get_settings

ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


def main() -> int:
    settings = get_settings()
    config = Config(str(ALEMBIC_INI))
    config.attributes["db_url"] = str(settings.database_url)
    command.upgrade(config, "head")
    print("Database migrations are up to date.")

    if not settings.demo_mode:
        return 0
    from backend.db.session import SessionLocal
    from backend.scripts.demo import load_demo

    with SessionLocal() as db:
        if db.scalar(select(func.count()).select_from(User)):
            print("Demo mode: data already present, nothing loaded.")
            return 0
        load_demo(db, settings)
    print("Demo mode: demo data and a published timetable were loaded.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
