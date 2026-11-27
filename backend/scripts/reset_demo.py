"""Restores the public demo to its original data (DEMO_MODE only).

    python -m backend.scripts.reset_demo

Run nightly by .github/workflows/reset-demo.yml so visitors' changes do not pile up.
Refuses to run without DEMO_MODE=true: it deletes ALL data.
"""

import sys

from backend.config import get_settings
from backend.db.session import SessionLocal
from backend.scripts.demo import load_demo, require_demo, wipe


def main() -> int:
    settings = get_settings()
    try:
        require_demo(settings)
    except RuntimeError as error:
        print(error, file=sys.stderr)
        return 1
    with SessionLocal() as db:
        wipe(db)
        load_demo(db, settings)
    print("Demo data restored.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
