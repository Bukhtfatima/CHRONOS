"""Users (login accounts) and departments (SRS 7.1: Users, Departments)."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, text, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.models._types import pg_enum
from backend.app.models.enums import Role
from backend.db.base import Base, CreatedAtMixin

if TYPE_CHECKING:
    from backend.app.models.academic import Course, Student, Teacher
    from backend.app.models.timetables import Timetable


class Department(Base):
    __tablename__ = "departments"

    department_id: Mapped[int] = mapped_column(primary_key=True)
    department_name: Mapped[str] = mapped_column(String(100), unique=True)

    # SRS 7.2: one department has many students, teachers and courses.
    students: Mapped[list[Student]] = relationship(
        back_populates="department", passive_deletes="all"
    )
    teachers: Mapped[list[Teacher]] = relationship(
        back_populates="department", passive_deletes="all"
    )
    courses: Mapped[list[Course]] = relationship(back_populates="department", passive_deletes="all")
    timetables: Mapped[list[Timetable]] = relationship(
        back_populates="department", passive_deletes="all"
    )


class User(CreatedAtMixin, Base):
    """A login account. Students are NOT users (BR-16)."""

    __tablename__ = "users"
    __table_args__ = (
        # A Department Head always belongs to the department they manage.
        CheckConstraint(
            "role <> 'DEPARTMENT_HEAD' OR department_id IS NOT NULL",
            name="department_head_has_department",
        ),
        CheckConstraint("email = lower(email)", name="email_lowercase"),
    )

    user_id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    # Stored in lower case so the unique constraint is case-insensitive.
    email: Mapped[str] = mapped_column(String(254), unique=True)
    # Argon2id hash; the plain password is never stored (NFR-15).
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[Role] = mapped_column(pg_enum(Role, "user_role"))
    # Department Heads: the department they may act on. Teachers: copied for convenience.
    department_id: Mapped[int | None] = mapped_column(
        ForeignKey("departments.department_id", ondelete="RESTRICT"), index=True
    )
    # Deactivated accounts cannot sign in, but their history stays intact.
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=true())
    # Increased on logout, password change or deactivation: every session token that carries
    # an older number stops working immediately.
    session_version: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    department: Mapped[Department | None] = relationship()
    teacher: Mapped[Teacher | None] = relationship(back_populates="user", uselist=False)
