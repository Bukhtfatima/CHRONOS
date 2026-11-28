"""Password hashing (NFR-15) and the optional demo-data script."""

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.models import (
    AcademicSession,
    Course,
    Enrollment,
    Role,
    Student,
    TeacherAvailability,
    User,
)
from backend.core.passwords import hash_password, is_strong_password, verify_password
from backend.scripts.seed import seed


@pytest.mark.parametrize(
    ("password", "ok"),
    [
        ("Chronos2026", True),
        ("short1A", False),  # 7 characters
        ("alllowercase1", False),
        ("ALLUPPERCASE1", False),
        ("NoDigitsHere", False),
        ("A1" + "a" * 127, False),  # longer than 128
    ],
)
def test_password_rule(password: str, ok: bool) -> None:
    assert is_strong_password(password) is ok


def test_argon2id_hash_and_verify() -> None:
    hashed = hash_password("Valid-Pass-1")
    assert hashed.startswith("$argon2id$")
    assert "Valid-Pass-1" not in hashed
    assert verify_password("Valid-Pass-1", hashed)
    assert not verify_password("valid-pass-1", hashed)
    assert not verify_password("Valid-Pass-1", "not-a-hash")
    with pytest.raises(ValueError):
        hash_password("weak")


def test_seed_creates_the_demo_data_once(db: Session) -> None:
    passwords = seed(db)

    def count(model: type) -> int:
        return db.scalar(select(func.count()).select_from(model)) or 0

    assert count(User) == 8
    assert count(Student) == 120
    assert count(Course) == 7  # SE-361 theory and SE-361L lab are separate courses
    assert count(Enrollment) == 840
    assert [
        s.name for s in db.scalars(select(AcademicSession).order_by(AcademicSession.start_date))
    ] == [
        "Fall 2026",
        "Spring 2027",
    ]
    # 6 teachers x 20 slots, minus Engr. Amir Mal's two busy Thursday slots.
    assert count(TeacherAvailability) == 118

    hod = db.scalar(select(User).where(User.role == Role.DEPARTMENT_HEAD))
    assert hod is not None and hod.name == "Dr. Arifa Bhutto" and hod.department_id is not None
    first = db.scalars(select(Student).order_by(Student.student_id).limit(5)).all()
    assert [s.name for s in first] == [
        "Ayesha Siddiqui", "Hamza Khoso", "Mehwish Jatoi", "Bilal Panhwar", "Zainab Mangi",
    ]  # fmt: skip

    # Every account gets its own strong random password; only hashes are stored.
    assert len(set(passwords.values())) == 8
    for email, password in passwords.items():
        assert is_strong_password(password)
        user = db.scalar(select(User).where(User.email == email))
        assert user is not None and verify_password(password, user.password_hash)
        assert password not in user.password_hash

    with pytest.raises(RuntimeError):
        seed(db)
