"""Create an Administrator account from the terminal (alternative to the first-run screen).

    backend\\.venv\\Scripts\\python -m backend.scripts.create_admin

The password is typed twice and never shown or logged.
"""

import getpass
import sys

from sqlalchemy import select

from backend.app.models import Role, User
from backend.core.passwords import PASSWORD_RULE_MESSAGE, hash_password, is_strong_password
from backend.db.session import SessionLocal


def main() -> int:
    name = input("Full name: ").strip()
    email = input("Email: ").strip().lower()
    if not name or "@" not in email:
        print("A name and a valid email are required.", file=sys.stderr)
        return 1
    password = getpass.getpass("Password: ")
    if not is_strong_password(password):
        print(PASSWORD_RULE_MESSAGE, file=sys.stderr)
        return 1
    if getpass.getpass("Repeat password: ") != password:
        print("The passwords do not match.", file=sys.stderr)
        return 1

    with SessionLocal() as db:
        if db.scalar(select(User).where(User.email == email)) is not None:
            print("An account with this email already exists.", file=sys.stderr)
            return 1
        db.add(
            User(
                name=name,
                email=email,
                role=Role.ADMINISTRATOR,
                password_hash=hash_password(password),
            )
        )
        db.commit()
    print(f"Administrator account created for {email}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
