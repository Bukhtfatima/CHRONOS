"""/api/users – administrators manage login accounts (HOD, teacher and admin accounts).

Also POST /api/auth/password for a signed-in user to change their own password.
"""

from typing import Annotated

from fastapi import APIRouter, Path, Query, Response, status

from backend.api.deps import AppSettings, CurrentUser, DbSession
from backend.api.roles import AdminUser, Paging
from backend.app.models import Role
from backend.app.schemas import users as s
from backend.app.schemas.auth import UserOut
from backend.app.schemas.common import Page
from backend.services import auth as auth_service
from backend.services import users as service

router = APIRouter(prefix="/users", tags=["users"])
password_router = APIRouter(prefix="/auth", tags=["auth"])
UserId = Annotated[int, Path(ge=1)]


@router.get("", response_model=Page[s.UserAccountOut])
def list_users(
    db: DbSession,
    user: AdminUser,
    params: Paging,
    role: Annotated[Role | None, Query()] = None,
    active: Annotated[bool | None, Query()] = None,
) -> Page[s.UserAccountOut]:
    items, total = service.list_users(db, params, role, active)
    return Page[s.UserAccountOut](
        items=[service.account_out(u) for u in items],
        total=total,
        page=params.page,
        page_size=params.page_size,
    )


@router.get("/{user_id}", response_model=s.UserAccountOut)
def get_user(db: DbSession, user: AdminUser, user_id: UserId) -> s.UserAccountOut:
    return service.account_out(service.get_user(db, user_id))


@router.post("", response_model=s.UserAccountOut, status_code=status.HTTP_201_CREATED)
def create_user(db: DbSession, user: AdminUser, body: s.UserCreate) -> s.UserAccountOut:
    return service.account_out(service.create_user(db, body))


@router.patch("/{user_id}", response_model=s.UserAccountOut)
def update_user(
    db: DbSession, user: AdminUser, user_id: UserId, body: s.UserUpdate
) -> s.UserAccountOut:
    return service.account_out(service.update_user(db, user, user_id, body))


@router.post("/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT)
def reset_password(
    db: DbSession, user: AdminUser, user_id: UserId, body: s.PasswordReset
) -> Response:
    """Sets a new password and signs the account out everywhere."""
    service.reset_password(db, user_id, body)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@password_router.post("/password", response_model=UserOut)
def change_own_password(
    response: Response,
    db: DbSession,
    settings: AppSettings,
    user: CurrentUser,
    body: s.PasswordChange,
) -> UserOut:
    """Changes the signed-in user's password. Other sessions end; this one gets a new cookie."""
    service.change_own_password(db, user, body)
    auth_service.start_session(response, settings, user, persistent=False)
    return auth_service.user_out(user)
