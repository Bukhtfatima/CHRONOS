"""Login account management (administrators) and password changes."""

from datetime import datetime
from typing import Annotated

from pydantic import Field

from backend.app.models import Role
from backend.app.schemas.auth import Email, StrongPassword
from backend.app.schemas.common import ApiModel, StrictModel, Text

RoleField = Annotated[Role, Field(strict=False)]


class UserAccountOut(ApiModel):
    user_id: int
    name: str
    email: str
    role: Role
    department_id: int | None
    teacher_id: str | None
    is_active: bool
    created_at: datetime
    last_login_at: datetime | None


class UserCreate(StrictModel):
    """Administrators and Department Heads. Teachers are created on the Teachers tab, which
    also creates their teacher record."""

    name: Text(100, 2)
    email: Email
    role: RoleField
    department_id: Annotated[int, Field(ge=1)] | None = None
    password: StrongPassword


class UserUpdate(StrictModel):
    name: Text(100, 2) | None = None
    email: Email | None = None
    role: RoleField | None = None
    department_id: Annotated[int, Field(ge=1)] | None = None
    is_active: bool | None = None


class PasswordReset(StrictModel):
    """An administrator sets a new password for an account."""

    password: StrongPassword


class PasswordChange(StrictModel):
    """A signed-in user changes their own password."""

    current_password: str = Field(min_length=1, max_length=128)
    new_password: StrongPassword
