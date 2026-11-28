"""Optional demo data: the same people, courses and rooms as the frontend mocks.

The real system starts EMPTY. Run this only on a development database, and only once:
    backend\\.venv\\Scripts\\python -m backend.scripts.seed

A strong random password is generated for every account and printed ONCE. Nothing is
hard-coded and nothing is written to disk.
"""

import secrets
import string
import sys
from datetime import date, time

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.models import (
    AcademicSession,
    Classroom,
    Course,
    Department,
    Enrollment,
    Role,
    RoomType,
    Student,
    Teacher,
    TeacherAvailability,
    User,
    Weekday,
)
from backend.config import get_settings
from backend.core.passwords import hash_password, is_strong_password

DEPARTMENTS = ["Software Engineering", "Computer Science", "Information Technology"]

# (name, email, role)
STAFF = [
    ("Admin Office", "admin@usindh.edu.pk", Role.ADMINISTRATOR),
    ("Dr. Arifa Bhutto", "hod.cs@usindh.edu.pk", Role.DEPARTMENT_HEAD),
]

# (teacher_id, name, email, designation)
TEACHERS = [
    ("T-001", "Engr. Amir Mal", "amir.mal@usindh.edu.pk", "Associate Professor"),
    ("T-002", "Engr. Imran Chandio", "imran.chandio@usindh.edu.pk", "Lecturer"),
    ("T-003", "Dr. Sana Memon", "sana.memon@usindh.edu.pk", "Assistant Professor"),
    ("T-004", "Ms. Hina Soomro", "hina.soomro@usindh.edu.pk", "Lecturer"),
    ("T-005", "Mr. Zeeshan Leghari", "zeeshan.leghari@usindh.edu.pk", "Lecturer"),
    ("T-006", "Ms. Nida Rajput", "nida.rajput@usindh.edu.pk", "Lecturer"),
]

# (code, title, teacher_id, weekly_sessions, requires_lab) – Semester 6 of Software Engineering.
COURSES = [
    # One teacher, theory and lab: separate courses with their own codes.
    ("SE-361", "Software Construction", "T-001", 3, False),
    ("SE-361L", "Software Construction Lab", "T-001", 1, True),
    ("CS-363", "Database Systems", "T-002", 3, False),
    ("SE-365", "Web Engineering", "T-003", 3, False),
    ("SE-362", "Project Management", "T-004", 3, False),
    ("CS-364", "Computer Networks", "T-005", 3, False),
    ("HU-366", "Technical Writing", "T-006", 2, False),
]

# (room_id, room_name, capacity, room_type)
ROOMS = [
    ("R-112", "Room 112", 120, RoomType.LECTURE),
    ("R-204", "Room 204", 60, RoomType.LECTURE),
    ("R-301", "Room 301", 60, RoomType.LECTURE),
    ("L-001", "Lab 1", 40, RoomType.LAB),
    ("L-002", "Lab 2", 120, RoomType.LAB),  # main computer lab: fits the whole semester
    ("H-001", "Exam Hall A", 150, RoomType.EXAM_HALL),
]

# (name, start, end) – academic sessions (FR-09)
SESSIONS = [
    ("Fall 2026", date(2026, 9, 1), date(2027, 1, 15)),
    ("Spring 2027", date(2027, 2, 1), date(2027, 6, 15)),
]

FIRST = ["Ayesha", "Hamza", "Mehwish", "Bilal", "Zainab", "Ali", "Sara", "Usman", "Fatima",
         "Ahmed", "Hira", "Saad"]  # fmt: skip
LAST = ["Siddiqui", "Khoso", "Jatoi", "Panhwar", "Mangi", "Memon", "Shaikh", "Abbasi",
        "Laghari", "Qureshi"]  # fmt: skip

WEEKDAYS = [Weekday.MONDAY, Weekday.TUESDAY, Weekday.WEDNESDAY, Weekday.THURSDAY, Weekday.FRIDAY]
SLOTS = [(time(8, 30), time(10, 0)), (time(10, 0), time(11, 30)),
         (time(12, 0), time(13, 30)), (time(13, 30), time(15, 0))]  # fmt: skip
# Engr. Amir Mal is busy on Thursday 12:00 and 13:30 (18 of 20 slots available).
BUSY = {("T-001", Weekday.THURSDAY, time(12, 0)), ("T-001", Weekday.THURSDAY, time(13, 30))}

STUDENT_COUNT = 120


def generate_password() -> str:
    """A random 16-character password that satisfies NFR-15."""
    alphabet = string.ascii_letters + string.digits
    while True:
        candidate = "".join(secrets.choice(alphabet) for _ in range(16))
        if is_strong_password(candidate):
            return candidate


def student_name(index: int) -> str:
    if index < 5:  # the first five match the Academic Data design
        return f"{FIRST[index]} {LAST[index]}"
    return f"{FIRST[index % len(FIRST)]} {LAST[(index * 7) % len(LAST)]}"


def seed(db: Session, password: str | None = None) -> dict[str, str]:
    """Inserts the demo data and returns {email: password}. Caller commits.

    Every account gets its own random password, unless `password` is given (public demo:
    one shared password from DEMO_PASSWORD)."""
    if db.scalar(select(func.count()).select_from(User)):
        raise RuntimeError(
            "The database already has users. Demo data is only for an empty database."
        )

    departments = [Department(department_name=name) for name in DEPARTMENTS]
    db.add_all(departments)
    db.flush()
    software = departments[0]

    passwords: dict[str, str] = {}

    shared_hash = hash_password(password) if password else None

    def add_user(name: str, email: str, role: Role, department_id: int | None) -> User:
        account_password = password or generate_password()
        passwords[email] = account_password
        user = User(
            name=name,
            email=email,
            role=role,
            department_id=department_id,
            password_hash=shared_hash or hash_password(account_password),
        )
        db.add(user)
        return user

    for name, email, role in STAFF:
        add_user(
            name, email, role, software.department_id if role == Role.DEPARTMENT_HEAD else None
        )

    teachers: list[Teacher] = []
    for teacher_id, name, email, designation in TEACHERS:
        user = add_user(name, email, Role.TEACHER, software.department_id)
        db.flush()
        teachers.append(
            Teacher(
                teacher_id=teacher_id,
                user_id=user.user_id,
                department_id=software.department_id,
                designation=designation,
            )
        )
    db.add_all(teachers)
    db.flush()

    courses = [
        Course(
            department_id=software.department_id,
            course_code=code,
            course_title=title,
            semester=6,
            teacher_id=teacher_id,
            weekly_sessions=sessions,
            requires_lab=lab,
        )
        for code, title, teacher_id, sessions, lab in COURSES
    ]
    db.add_all(courses)
    db.add_all(
        Classroom(room_id=room_id, room_name=name, capacity=capacity, room_type=room_type)
        for room_id, name, capacity, room_type in ROOMS
    )
    db.add_all(
        AcademicSession(name=name, start_date=start, end_date=end) for name, start, end in SESSIONS
    )

    students = [
        Student(
            student_id=f"S-{n:04d}",
            roll_number=f"2023-SE-{n:03d}",
            name=student_name(n - 1),
            department_id=software.department_id,
            program="BS Software Engineering",
            semester=6,
        )
        for n in range(1, STUDENT_COUNT + 1)
    ]
    db.add_all(students)
    db.flush()

    db.add_all(
        Enrollment(student_id=s.student_id, course_id=c.course_id)
        for s in students
        for c in courses
    )
    db.add_all(
        TeacherAvailability(teacher_id=t.teacher_id, day=day, start_time=start, end_time=end)
        for t in teachers
        for day in WEEKDAYS
        for start, end in SLOTS
        if (t.teacher_id, day, start) not in BUSY
    )
    db.flush()
    return passwords


def main() -> int:
    from backend.db.session import SessionLocal

    if get_settings().is_production:
        print("Refusing to load demo data in production.", file=sys.stderr)
        return 1
    with SessionLocal() as db:
        try:
            passwords = seed(db)
            db.commit()
        except RuntimeError as error:
            db.rollback()
            print(error, file=sys.stderr)
            return 1

    print(
        "Demo data loaded: 3 departments, 8 accounts, 7 courses, 6 rooms, 2 sessions, 120 students."
    )
    print("Passwords are shown ONCE. Store them safely; they are not saved anywhere.\n")
    width = max(len(email) for email in passwords)
    for email, password in passwords.items():
        print(f"  {email.ljust(width)}  {password}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
