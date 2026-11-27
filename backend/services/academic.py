"""Academic data (FR-06 – FR-13): departments, students, teachers, courses, rooms, enrollments.

Reads are scoped by role: Department Heads and teachers only see their own department.
Writes are for administrators (checked in the routers with require_role).
"""

from collections.abc import Sequence
from datetime import date
from typing import Any

from sqlalchemy import Select, delete, or_, select
from sqlalchemy.orm import Session

from backend.app.models import (
    AcademicSession,
    Classroom,
    Course,
    Department,
    Enrollment,
    Role,
    Student,
    Teacher,
    User,
)
from backend.app.schemas import academic as schemas
from backend.app.schemas.common import PageParams
from backend.core.passwords import hash_password
from backend.services.errors import (
    ConflictError,
    ForbiddenError,
    InvalidDataError,
    NotFoundError,
    saving,
)
from backend.services.pagination import like, paginate

# An account created without a password cannot sign in until an administrator sets one.
# This is not a valid hash, so no password can ever match it.
NO_PASSWORD = "!no-password-set"  # noqa: S105 - a marker that no password can match


def department_scope(user: User, requested: int | None) -> int | None:
    """Administrators see every department (or the one they filter on); everyone else only
    their own department, whatever they ask for."""
    if user.role is Role.ADMINISTRATOR:
        return requested
    if user.department_id is None or (requested is not None and requested != user.department_id):
        raise ForbiddenError()
    return user.department_id


def _get(db: Session, model: type[Any], key: object, what: str) -> Any:
    record = db.get(model, key)
    if record is None:
        raise NotFoundError(f"This {what} was not found.")
    return record


def _apply(record: object, changes: dict[str, Any]) -> None:
    for field, value in changes.items():
        setattr(record, field, value)


# ---------------------------------------------------------------- departments


def list_departments(db: Session, params: PageParams) -> tuple[Sequence[Department], int]:
    stmt = select(Department).order_by(Department.department_name)
    if params.search:
        stmt = stmt.where(Department.department_name.ilike(like(params.search)))
    return paginate(db, stmt, params)


def create_department(db: Session, body: schemas.DepartmentCreate) -> Department:
    department = Department(department_name=body.department_name)
    with saving(db, duplicate="A department with this name already exists."):
        db.add(department)
    return department


def update_department(
    db: Session, department_id: int, body: schemas.DepartmentUpdate
) -> Department:
    department = _get(db, Department, department_id, "department")
    with saving(db, duplicate="A department with this name already exists."):
        _apply(department, body.model_dump(exclude_unset=True, exclude_none=True))
    return department


def delete_department(db: Session, department_id: int) -> None:
    department = _get(db, Department, department_id, "department")
    with saving(db, deleting=True):
        db.delete(department)


# ---------------------------------------------------------------- students


def list_students(db: Session, user: User, params: PageParams) -> tuple[Sequence[Student], int]:
    stmt = select(Student).order_by(Student.student_id)
    department_id = department_scope(user, params.department_id)
    if department_id is not None:
        stmt = stmt.where(Student.department_id == department_id)
    if params.search:
        pattern = like(params.search)
        stmt = stmt.where(
            or_(
                Student.student_id.ilike(pattern),
                Student.roll_number.ilike(pattern),
                Student.name.ilike(pattern),
            )
        )
    return paginate(db, stmt, params)


def get_student(db: Session, user: User, student_id: str) -> Student:
    student = _get(db, Student, student_id, "student")
    department_scope(user, student.department_id)
    return student


def create_student(db: Session, body: schemas.StudentCreate) -> Student:
    student = Student(**body.model_dump())
    with saving(db, duplicate="A student with this ID or roll number already exists."):
        db.add(student)
    return student


def update_student(db: Session, student_id: str, body: schemas.StudentUpdate) -> Student:
    student = _get(db, Student, student_id, "student")
    with saving(db, duplicate="A student with this roll number already exists."):
        _apply(student, body.model_dump(exclude_unset=True, exclude_none=True))
    return student


def delete_student(db: Session, student_id: str) -> None:
    student = _get(db, Student, student_id, "student")
    with saving(db, deleting=True):
        db.delete(student)  # enrollments are removed with the student


# ---------------------------------------------------------------- teachers


def _teacher_query() -> Select[tuple[Teacher]]:
    return select(Teacher).join(Teacher.user).order_by(Teacher.teacher_id)


def list_teachers(db: Session, user: User, params: PageParams) -> tuple[Sequence[Teacher], int]:
    stmt = _teacher_query()
    department_id = department_scope(user, params.department_id)
    if department_id is not None:
        stmt = stmt.where(Teacher.department_id == department_id)
    if params.search:
        pattern = like(params.search)
        stmt = stmt.where(
            or_(
                Teacher.teacher_id.ilike(pattern),
                User.name.ilike(pattern),
                Teacher.designation.ilike(pattern),
            )
        )
    return paginate(db, stmt, params)


def get_teacher(db: Session, user: User, teacher_id: str) -> Teacher:
    teacher = _get(db, Teacher, teacher_id, "teacher")
    department_scope(user, teacher.department_id)
    return teacher


def _email_taken(db: Session, email: str, except_user_id: int | None = None) -> bool:
    stmt = select(User.user_id).where(User.email == email)
    if except_user_id is not None:
        stmt = stmt.where(User.user_id != except_user_id)
    return db.scalar(stmt) is not None


def create_teacher(db: Session, body: schemas.TeacherCreate) -> Teacher:
    """Creates the teacher's login account and teacher record together (one transaction)."""
    if db.get(Teacher, body.teacher_id) is not None:
        raise ConflictError("A teacher with this ID already exists.")
    if _email_taken(db, body.email):
        raise ConflictError("An account with this email already exists.")
    user = User(
        name=body.name,
        email=body.email,
        role=Role.TEACHER,
        department_id=body.department_id,
        password_hash=hash_password(body.password) if body.password else NO_PASSWORD,
    )
    teacher = Teacher(
        teacher_id=body.teacher_id, department_id=body.department_id, designation=body.designation
    )
    with saving(db, duplicate="A teacher with this ID or email already exists."):
        db.add(user)
        db.flush()
        teacher.user_id = user.user_id
        db.add(teacher)
    db.refresh(teacher)
    return teacher


def update_teacher(db: Session, teacher_id: str, body: schemas.TeacherUpdate) -> Teacher:
    teacher = _get(db, Teacher, teacher_id, "teacher")
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    if "email" in changes and _email_taken(db, changes["email"], teacher.user_id):
        raise ConflictError("An account with this email already exists.")
    with saving(db, duplicate="An account with this email already exists."):
        if "name" in changes:
            teacher.user.name = changes.pop("name")
        if "email" in changes:
            teacher.user.email = changes.pop("email")
        if "department_id" in changes:
            teacher.user.department_id = changes["department_id"]
        _apply(teacher, changes)
    return teacher


def delete_teacher(db: Session, teacher_id: str) -> None:
    """Removes the teacher and their login account, unless they are used in timetables."""
    teacher = _get(db, Teacher, teacher_id, "teacher")
    user = teacher.user
    with saving(db, deleting=True):
        db.delete(teacher)
        db.flush()
        db.delete(user)


# ---------------------------------------------------------------- courses


def _check_teacher(db: Session, teacher_id: str | None) -> None:
    if teacher_id is not None and db.get(Teacher, teacher_id) is None:
        raise NotFoundError("The selected teacher does not exist.")


def list_courses(db: Session, user: User, params: PageParams) -> tuple[Sequence[Course], int]:
    stmt = select(Course).order_by(Course.course_code)
    department_id = department_scope(user, params.department_id)
    if department_id is not None:
        stmt = stmt.where(Course.department_id == department_id)
    if params.search:
        pattern = like(params.search)
        stmt = stmt.where(
            or_(Course.course_code.ilike(pattern), Course.course_title.ilike(pattern))
        )
    return paginate(db, stmt, params)


def get_course(db: Session, user: User, course_id: int) -> Course:
    course = _get(db, Course, course_id, "course")
    department_scope(user, course.department_id)
    return course


def create_course(db: Session, body: schemas.CourseCreate) -> Course:
    _check_teacher(db, body.teacher_id)
    course = Course(**body.model_dump())
    with saving(db, duplicate="A course with this code already exists."):
        db.add(course)
    return course


def update_course(db: Session, course_id: int, body: schemas.CourseUpdate) -> Course:
    course = _get(db, Course, course_id, "course")
    changes = body.model_dump(exclude_unset=True)
    # Only teacher_id may be cleared with null; other nulls mean "unchanged".
    changes = {k: v for k, v in changes.items() if v is not None or k == "teacher_id"}
    _check_teacher(db, changes.get("teacher_id"))
    with saving(db, duplicate="A course with this code already exists."):
        _apply(course, changes)
    return course


def delete_course(db: Session, course_id: int) -> None:
    course = _get(db, Course, course_id, "course")
    with saving(db, deleting=True):
        db.delete(course)


# ---------------------------------------------------------------- rooms


def list_rooms(db: Session, params: PageParams) -> tuple[Sequence[Classroom], int]:
    stmt = select(Classroom).order_by(Classroom.room_id)
    if params.search:
        pattern = like(params.search)
        stmt = stmt.where(or_(Classroom.room_id.ilike(pattern), Classroom.room_name.ilike(pattern)))
    return paginate(db, stmt, params)


def get_room(db: Session, room_id: str) -> Classroom:
    return _get(db, Classroom, room_id, "room")


def create_room(db: Session, body: schemas.ClassroomCreate) -> Classroom:
    room = Classroom(**body.model_dump())
    with saving(db, duplicate="A room with this ID or name already exists."):
        db.add(room)
    return room


def update_room(db: Session, room_id: str, body: schemas.ClassroomUpdate) -> Classroom:
    room = get_room(db, room_id)
    with saving(db, duplicate="A room with this name already exists."):
        _apply(room, body.model_dump(exclude_unset=True, exclude_none=True))
    return room


def delete_room(db: Session, room_id: str) -> None:
    room = get_room(db, room_id)
    with saving(db, deleting=True):
        db.delete(room)


# ---------------------------------------------------------------- academic sessions (FR-09)

SESSION_DUPLICATE = "A session with this name already exists, or it overlaps another session."


def list_sessions(db: Session, params: PageParams) -> tuple[Sequence[AcademicSession], int]:
    """Newest first."""
    stmt = select(AcademicSession).order_by(AcademicSession.start_date.desc())
    if params.search:
        stmt = stmt.where(AcademicSession.name.ilike(like(params.search)))
    return paginate(db, stmt, params)


def get_session(db: Session, session_id: int) -> AcademicSession:
    return _get(db, AcademicSession, session_id, "session")


def _check_no_overlap(db: Session, start: date, end: date, own_id: int | None = None) -> None:
    """A clear message for the common case; the exclusion constraint still guards races."""
    stmt = select(AcademicSession).where(
        AcademicSession.start_date <= end, AcademicSession.end_date >= start
    )
    if own_id is not None:
        stmt = stmt.where(AcademicSession.session_id != own_id)
    other = db.scalars(stmt.limit(1)).first()
    if other is not None:
        raise ConflictError(
            f"These dates overlap {other.name} "
            f"({other.start_date:%d %b %Y} to {other.end_date:%d %b %Y})."
        )


def create_session(db: Session, body: schemas.AcademicSessionCreate) -> AcademicSession:
    _check_no_overlap(db, body.start_date, body.end_date)
    record = AcademicSession(**body.model_dump())
    with saving(db, duplicate=SESSION_DUPLICATE):
        db.add(record)
    return record


def update_session(
    db: Session, session_id: int, body: schemas.AcademicSessionUpdate
) -> AcademicSession:
    record = get_session(db, session_id)
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    start = changes.get("start_date", record.start_date)
    end = changes.get("end_date", record.end_date)
    if end <= start:
        raise InvalidDataError(schemas.SESSION_DATES_MESSAGE)
    if (end - start).days > schemas.MAX_SESSION_DAYS:
        raise InvalidDataError(schemas.SESSION_LENGTH_MESSAGE)
    _check_no_overlap(db, start, end, own_id=session_id)
    with saving(db, duplicate=SESSION_DUPLICATE):
        _apply(record, changes)
    return record


def delete_session(db: Session, session_id: int) -> None:
    """Timetables keep their own dates, so deleting a session never changes a timetable."""
    record = get_session(db, session_id)
    with saving(db, deleting=True):
        db.delete(record)


# ---------------------------------------------------------------- enrollments


def list_enrollments(
    db: Session,
    user: User,
    params: PageParams,
    student_id: str | None = None,
    course_id: int | None = None,
) -> tuple[Sequence[Enrollment], int]:
    stmt = select(Enrollment).join(Enrollment.student).order_by(Enrollment.enrollment_id)
    department_id = department_scope(user, params.department_id)
    if department_id is not None:
        stmt = stmt.where(Student.department_id == department_id)
    if student_id:
        stmt = stmt.where(Enrollment.student_id == student_id.strip().upper())
    if course_id:
        stmt = stmt.where(Enrollment.course_id == course_id)
    if params.search:
        stmt = stmt.where(Enrollment.student_id.ilike(like(params.search)))
    return paginate(db, stmt, params)


def get_enrollment(db: Session, enrollment_id: int) -> Enrollment:
    return _get(db, Enrollment, enrollment_id, "enrollment")


def create_enrollment(db: Session, body: schemas.EnrollmentCreate) -> Enrollment:
    enrollment = Enrollment(**body.model_dump())
    with saving(db, duplicate="This student is already enrolled in this course."):
        db.add(enrollment)
    return enrollment


def update_enrollment(
    db: Session, enrollment_id: int, body: schemas.EnrollmentUpdate
) -> Enrollment:
    enrollment = get_enrollment(db, enrollment_id)
    with saving(db, duplicate="This student is already enrolled in this course."):
        _apply(enrollment, body.model_dump(exclude_unset=True, exclude_none=True))
    return enrollment


def delete_enrollment(db: Session, enrollment_id: int) -> None:
    enrollment = get_enrollment(db, enrollment_id)
    with saving(db, deleting=True):
        db.execute(delete(Enrollment).where(Enrollment.enrollment_id == enrollment.enrollment_id))
