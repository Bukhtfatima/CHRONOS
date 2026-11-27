"""Auth request and response models. Shapes match frontend/src/types/user.ts."""

import re
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from backend.app.models import Role
from backend.core.passwords import PASSWORD_RULE_MESSAGE, is_strong_password

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _normalize_email(value: str) -> str:
    value = value.strip().lower()
    if not _EMAIL.fullmatch(value):
        raise ValueError("Enter a valid email address.")
    return value


def _strong_password(value: str) -> str:
    if not is_strong_password(value):
        raise ValueError(PASSWORD_RULE_MESSAGE)
    return value


Email = Annotated[str, Field(min_length=3, max_length=254), AfterValidator(_normalize_email)]
StrongPassword = Annotated[str, Field(max_length=128), AfterValidator(_strong_password)]


class StrictModel(BaseModel):
    """Rejects unknown fields and type coercion (e.g. "true" for a boolean)."""

    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=False)


class LoginRequest(StrictModel):
    email: Email
    # Any length up to 128: the strength rule is enforced when a password is set, not at login.
    password: str = Field(min_length=1, max_length=128)
    remember_me: bool = False


class SetupRequest(StrictModel):
    """First-run setup: creates the first Administrator account."""

    name: str = Field(min_length=2, max_length=100)
    email: Email
    password: StrongPassword


class DemoAccount(BaseModel):
    role: Role
    name: str
    email: str


class DemoInfo(BaseModel):
    """Public showcase only (DEMO_MODE): shared demo logins shown on the sign-in page."""

    password: str
    accounts: list[DemoAccount]


class SetupStatus(BaseModel):
    needs_setup: bool
    demo: DemoInfo | None = None


class UserOut(BaseModel):
    """The signed-in user (frontend type `User`). Never contains the password hash."""

    model_config = ConfigDict(from_attributes=True)

    user_id: int
    name: str
    email: str
    role: Role
    # For teachers: their teacher record, so teacher pages can find their own classes.
    teacher_id: str | None = None
    department_id: int | None = None
