"""Login accounts: administrators create and manage HOD, teacher and admin accounts.

Passwords are only ever stored as Argon2id hashes. Every password change, role change or
deactivation ends the account's existing sessions (session_version).
"""

from collections.abc import Sequence

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from backend.app.models import Role, User
from backend.app.schemas import users as schemas
from backend.app.schemas.common import PageParams
from backend.app.schemas.users import UserAccountOut
from backend.core.passwords import hash_password, verify_password
from backend.services.errors import ConflictError, InvalidDataError, NotFoundError, saving
from backend.services.pagination import like, paginate

EMAIL_TAKEN = "An account with this email already exists."


def account_out(user: User) -> UserAccountOut:
    return UserAccountOut(
        user_id=user.user_id,
        name=user.name,
        email=user.email,
        role=user.role,
        department_id=user.department_id,
        teacher_id=user.teacher.teacher_id if user.teacher is not None else None,
        is_active=user.is_active,
        created_at=user.created_at,
        last_login_at=user.last_login_at,
    )


def list_users(
    db: Session, params: PageParams, role: Role | None = None, active: bool | None = None
) -> tuple[Sequence[User], int]:
    # The teacher link is loaded for the whole page in one query (no N+1 in account_out).
    stmt = select(User).options(selectinload(User.teacher)).order_by(User.name, User.user_id)
    if role is not None:
        stmt = stmt.where(User.role == role)
    if active is not None:
        stmt = stmt.where(User.is_active == active)
    if params.department_id is not None:
        stmt = stmt.where(User.department_id == params.department_id)
    if params.search:
        pattern = like(params.search)
        stmt = stmt.where(or_(User.name.ilike(pattern), User.email.ilike(pattern)))
    return paginate(db, stmt, params)


def get_user(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise NotFoundError("This account was not found.")
    return user


def _check_role_department(role: Role, department_id: int | None) -> None:
    if role is Role.DEPARTMENT_HEAD and department_id is None:
        raise InvalidDataError("A Department Head needs a department.")


def _active_admins(db: Session) -> int:
    return (
        db.scalar(
            select(func.count())
            .select_from(User)
            .where(User.role == Role.ADMINISTRATOR, User.is_active.is_(True))
        )
        or 0
    )


def create_user(db: Session, body: schemas.UserCreate) -> User:
    if body.role is Role.TEACHER:
        raise InvalidDataError(
            "Create teachers on the Teachers tab so their teacher record is created too."
        )
    _check_role_department(body.role, body.department_id)
    if db.scalar(select(User.user_id).where(User.email == body.email)) is not None:
        raise ConflictError(EMAIL_TAKEN)
    user = User(
        name=body.name,
        email=body.email,
        role=body.role,
        department_id=body.department_id,
        password_hash=hash_password(body.password),
    )
    with saving(db, duplicate=EMAIL_TAKEN):
        db.add(user)
    return user


def update_user(db: Session, actor: User, user_id: int, body: schemas.UserUpdate) -> User:
    user = get_user(db, user_id)
    changes = body.model_dump(exclude_unset=True, exclude_none=True)

    new_role: Role = changes.get("role", user.role)
    if (new_role is Role.TEACHER) != (user.role is Role.TEACHER):
        raise InvalidDataError("Teacher accounts are managed on the Teachers tab.")
    _check_role_department(new_role, changes.get("department_id", user.department_id))

    deactivating = changes.get("is_active") is False and user.is_active
    demoting = user.role is Role.ADMINISTRATOR and new_role is not Role.ADMINISTRATOR
    if user.user_id == actor.user_id and (deactivating or demoting):
        raise InvalidDataError("You cannot deactivate or demote your own account.")
    if (
        user.role is Role.ADMINISTRATOR
        and user.is_active
        and (deactivating or demoting)
        and _active_admins(db) <= 1
    ):
        raise ConflictError("CHRONOS needs at least one active Administrator.")

    if "email" in changes and db.scalar(
        select(User.user_id).where(User.email == changes["email"], User.user_id != user.user_id)
    ):
        raise ConflictError(EMAIL_TAKEN)

    with saving(db, duplicate=EMAIL_TAKEN):
        for field, value in changes.items():
            setattr(user, field, value)
        if user.teacher is not None and "department_id" in changes:
            user.teacher.department_id = changes["department_id"]
        if deactivating or demoting or "role" in changes:
            user.session_version += 1  # signed-in sessions end immediately
    return user


def reset_password(db: Session, user_id: int, body: schemas.PasswordReset) -> User:
    user = get_user(db, user_id)
    with saving(db):
        user.password_hash = hash_password(body.password)
        user.session_version += 1
    return user


def change_own_password(db: Session, user: User, body: schemas.PasswordChange) -> User:
    if not verify_password(body.current_password, user.password_hash):
        raise InvalidDataError("Your current password is not correct.")
    if body.current_password == body.new_password:
        raise InvalidDataError("Choose a password that is different from the current one.")
    with saving(db):
        user.password_hash = hash_password(body.new_password)
        user.session_version += 1
    return user
