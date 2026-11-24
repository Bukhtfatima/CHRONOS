"""Authentication: credential checks, sessions and first-run setup."""

from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session
from starlette.responses import Response

from backend.app.models import Role, User
from backend.app.schemas.auth import UserOut
from backend.config import Settings
from backend.core.cookies import set_session_cookies
from backend.core.passwords import DUMMY_HASH, hash_password, verify_and_update, verify_password
from backend.core.tokens import create_session_token, new_csrf_token

# Arbitrary constant for a PostgreSQL advisory lock that serialises first-run setup.
_SETUP_LOCK_ID = 0x0C4A0005


class SetupClosedError(Exception):
    """First-run setup is only possible while there are no accounts."""


@dataclass(frozen=True)
class IssuedSession:
    session_token: str
    csrf_token: str


def authenticate(db: Session, email: str, password: str) -> User | None:
    """Returns the user for correct credentials of an active account, otherwise None.

    Unknown email, wrong password and deactivated account behave the same (and take the same
    time), so nobody can find out which accounts exist.
    """
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        verify_password(password, DUMMY_HASH)
        return None
    valid, upgraded_hash = verify_and_update(password, user.password_hash)
    if not valid or not user.is_active:
        return None
    if upgraded_hash is not None:
        user.password_hash = upgraded_hash
    user.last_login_at = datetime.now(UTC)
    db.commit()
    return user


def start_session(
    response: Response, settings: Settings, user: User, *, persistent: bool
) -> IssuedSession:
    csrf_token = new_csrf_token()
    session_token = create_session_token(
        settings,
        user_id=user.user_id,
        session_version=user.session_version,
        csrf_token=csrf_token,
        persistent=persistent,
    )
    set_session_cookies(
        response,
        settings,
        session_token=session_token,
        csrf_token=csrf_token,
        persistent=persistent,
    )
    return IssuedSession(session_token=session_token, csrf_token=csrf_token)


def end_all_sessions(db: Session, user: User) -> None:
    """Logout: every token issued so far for this user stops working."""
    user.session_version += 1
    db.commit()


def setup_needed(db: Session) -> bool:
    return not db.scalar(select(func.count()).select_from(User))


def create_first_admin(db: Session, *, name: str, email: str, password: str) -> User:
    # Two simultaneous setup requests must not both create an administrator.
    db.execute(text("SELECT pg_advisory_xact_lock(:lock_id)"), {"lock_id": _SETUP_LOCK_ID})
    if not setup_needed(db):
        db.rollback()
        raise SetupClosedError
    user = User(
        name=name.strip(),
        email=email,
        role=Role.ADMINISTRATOR,
        password_hash=hash_password(password),
        last_login_at=datetime.now(UTC),
    )
    db.add(user)
    db.commit()
    return user


def user_out(user: User) -> UserOut:
    return UserOut(
        user_id=user.user_id,
        name=user.name,
        email=user.email,
        role=user.role,
        teacher_id=user.teacher.teacher_id if user.teacher is not None else None,
        department_id=user.department_id,
    )
