"""Timetables: generation, listing, detail and validation (FR-23 – FR-40, NFR-02, NFR-08, NFR-12).

Department Heads act only on their own department. Teachers only ever see PUBLISHED
timetables of their own department; drafts are invisible to them (FR-53).
"""

from collections import defaultdict
from collections.abc import Sequence

from sqlalchemy import func, select, text, tuple_
from sqlalchemy.orm import Session, selectinload

from backend.app.models import (
    ChangeHistory,
    Classroom,
    Course,
    Enrollment,
    Role,
    Student,
    Teacher,
    TeacherAvailability,
    Timetable,
    TimetableEntry,
    TimetableStatus,
    TimetableType,
    User,
)
from backend.app.schemas.timetables import GenerateTimetableRequest
from backend.config import Settings
from backend.services.academic import department_scope
from backend.services.conflict_checker import CheckContext, EntryFacts, check_entries
from backend.services.errors import InvalidDataError, NotFoundError, saving
from backend.services.scheduler import CourseInput, Problem, RoomInput, ScheduleResult, schedule
from backend.services.scheduling_common import (
    DEFAULT_EXAM_MINUTES,
    Availability,
    ConflictItem,
    ConflictType,
)

TYPE_LABEL = {
    TimetableType.CLASS: "Class timetable",
    TimetableType.EXAMINATION: "Examination timetable",
}
STATUS_TEXT = {
    TimetableStatus.DRAFT: "Draft generated",
    TimetableStatus.PENDING_APPROVAL: "Pending approval",
    TimetableStatus.APPROVED: "Approved",
    TimetableStatus.REJECTED: "Rejected",
    TimetableStatus.PUBLISHED: "Published",
}


def timetable_name(timetable: Timetable) -> str:
    return f"{TYPE_LABEL[timetable.timetable_type]} v{timetable.version}"


# ---------------------------------------------------------------- loading data


def enrolled_students(db: Session, course_ids: Sequence[int]) -> dict[int, frozenset[str]]:
    """Students of each course, for the student-clash rule (FR-27, FR-33, BR-01).

    A course without enrollments is taken by its whole semester cohort: every student of that
    department and semester. Otherwise a course whose enrollments were not entered yet could be
    placed at the same time as the semester's other classes. If the semester has no students in
    the system at all, one placeholder still keeps that semester's classes apart.
    """
    students: dict[int, set[str]] = defaultdict(set)
    if course_ids:
        for course_id, student_id in db.execute(
            select(Enrollment.course_id, Enrollment.student_id).where(
                Enrollment.course_id.in_(course_ids)
            )
        ):
            students[course_id].add(student_id)

    missing = [course_id for course_id in course_ids if not students.get(course_id)]
    if missing:
        semester_of = {
            course_id: (department_id, semester)
            for course_id, department_id, semester in db.execute(
                select(Course.course_id, Course.department_id, Course.semester).where(
                    Course.course_id.in_(missing)
                )
            )
        }
        cohorts: dict[tuple[int, int], set[str]] = defaultdict(set)
        for department_id, semester, student_id in db.execute(
            select(Student.department_id, Student.semester, Student.student_id).where(
                tuple_(Student.department_id, Student.semester).in_(set(semester_of.values()))
            )
        ):
            cohorts[department_id, semester].add(student_id)
        for course_id in missing:
            key = semester_of.get(course_id)
            if key is not None:
                students[course_id] = cohorts.get(key) or {f"semester-{key[0]}-{key[1]}"}
    return {course_id: frozenset(students.get(course_id, ())) for course_id in course_ids}


def teacher_availability(db: Session, teacher_ids: Sequence[str]) -> Availability:
    """Only teachers who entered availability are restricted (no rows = not entered yet)."""
    periods: dict[str, list] = defaultdict(list)  # type: ignore[type-arg]
    if teacher_ids:
        for teacher_id, day, start, end in db.execute(
            select(
                TeacherAvailability.teacher_id,
                TeacherAvailability.day,
                TeacherAvailability.start_time,
                TeacherAvailability.end_time,
            ).where(TeacherAvailability.teacher_id.in_(teacher_ids))
        ):
            periods[teacher_id].append((day, start, end))
    return dict(periods)


def build_problem(db: Session, body: GenerateTimetableRequest) -> Problem:
    courses = list(
        db.scalars(
            select(Course)
            .where(Course.department_id == body.department_id, Course.semester == body.semester)
            .options(selectinload(Course.teacher).joinedload(Teacher.user))
            .order_by(Course.course_code)
        )
    )
    if not courses:
        raise InvalidDataError(
            f"There are no courses for Semester {body.semester} in this department yet."
        )
    students = enrolled_students(db, [c.course_id for c in courses])
    teacher_ids = sorted({c.teacher_id for c in courses if c.teacher_id})
    rooms = [
        RoomInput(r.room_id, r.room_name, r.capacity, r.room_type)
        for r in db.scalars(select(Classroom).order_by(Classroom.room_id))
    ]
    return Problem(
        kind=body.timetable_type,
        start_date=body.start_date,
        end_date=body.end_date,
        courses=[
            CourseInput(
                course_id=c.course_id,
                course_code=c.course_code,
                teacher_id=c.teacher_id,
                teacher_name=c.teacher.name if c.teacher else "",
                weekly_sessions=c.weekly_sessions,
                requires_lab=c.requires_lab,
                students=students[c.course_id],
            )
            for c in courses
        ],
        rooms=rooms,
        availability=teacher_availability(db, teacher_ids),
        exam_minutes=body.exam_duration_minutes or DEFAULT_EXAM_MINUTES,
    )


# ---------------------------------------------------------------- generation


def _next_version(db: Session, body: GenerateTimetableRequest) -> int:
    current = db.scalar(
        select(func.max(Timetable.version)).where(
            Timetable.department_id == body.department_id,
            Timetable.semester == body.semester,
            Timetable.timetable_type == body.timetable_type,
        )
    )
    return (current or 0) + 1


def generate(
    db: Session, user: User, settings: Settings, body: GenerateTimetableRequest
) -> tuple[Timetable, list[ConflictItem]]:
    """Runs the scheduler and saves the draft, its entries and a history record in ONE
    transaction (NFR-08). Returns the draft and every conflict (checked + unresolved)."""
    department_scope(user, body.department_id)
    problem = build_problem(db, body)
    result: ScheduleResult = schedule(
        problem,
        time_limit_seconds=settings.scheduler_time_limit_seconds,
        workers=settings.scheduler_workers,
    )

    with saving(db, duplicate="Another draft was generated at the same time. Please try again."):
        # Serialise version numbers per department/semester/type.
        db.execute(
            text("SELECT pg_advisory_xact_lock(:a, :b)"),
            {
                "a": body.department_id,
                "b": body.semester * 10
                + (1 if body.timetable_type is TimetableType.EXAMINATION else 0),
            },
        )
        timetable = Timetable(
            department_id=body.department_id,
            semester=body.semester,
            timetable_type=body.timetable_type,
            version=_next_version(db, body),
            status=TimetableStatus.DRAFT,
            start_date=body.start_date,
            end_date=body.end_date,
            exam_duration_minutes=problem.exam_minutes
            if body.timetable_type is TimetableType.EXAMINATION
            else None,
            created_by=user.user_id,
        )
        db.add(timetable)
        db.flush()
        db.add_all(
            TimetableEntry(
                timetable_id=timetable.timetable_id,
                course_id=e.course_id,
                teacher_id=e.teacher_id,
                room_id=e.room_id,
                date=e.date,
                day=e.day,
                start_time=e.start,
                end_time=e.end,
            )
            for e in result.entries
        )
        db.add(
            ChangeHistory(
                timetable_id=timetable.timetable_id,
                changed_by=user.user_id,
                changed_by_role=user.role,
                description=timetable_name(timetable),
                old_values={"status": "None"},
                new_values={
                    "status": STATUS_TEXT[TimetableStatus.DRAFT],
                    "entries": len(result.entries),
                },
            )
        )
    db.refresh(timetable)
    return timetable, conflict_report(db, timetable, unresolved=result.unresolved)


# ---------------------------------------------------------------- reading


def _readable(user: User, timetable: Timetable) -> bool:
    if user.role is Role.ADMINISTRATOR:
        return True
    if user.department_id != timetable.department_id:
        return False
    return user.role is Role.DEPARTMENT_HEAD or timetable.status is TimetableStatus.PUBLISHED


def list_timetables(
    db: Session,
    user: User,
    *,
    department_id: int | None,
    semester: int | None,
    timetable_type: TimetableType | None,
    status: TimetableStatus | None,
) -> list[Timetable]:
    stmt = select(Timetable).order_by(Timetable.timetable_id.desc())
    scope = department_scope(user, department_id)
    if scope is not None:
        stmt = stmt.where(Timetable.department_id == scope)
    if user.role is Role.TEACHER:
        stmt = stmt.where(Timetable.status == TimetableStatus.PUBLISHED)
    if semester is not None:
        stmt = stmt.where(Timetable.semester == semester)
    if timetable_type is not None:
        stmt = stmt.where(Timetable.timetable_type == timetable_type)
    if status is not None:
        stmt = stmt.where(Timetable.status == status)
    return list(db.scalars(stmt))


def get_timetable(db: Session, user: User, timetable_id: int) -> Timetable:
    timetable = db.get(Timetable, timetable_id)
    # Not found and not allowed look the same, so drafts cannot be discovered (FR-72).
    if timetable is None or not _readable(user, timetable):
        raise NotFoundError("This timetable was not found.")
    return timetable


def entries_of(db: Session, timetable: Timetable) -> list[TimetableEntry]:
    return list(
        db.scalars(
            select(TimetableEntry)
            .where(TimetableEntry.timetable_id == timetable.timetable_id)
            .options(
                selectinload(TimetableEntry.course),
                selectinload(TimetableEntry.room),
                selectinload(TimetableEntry.teacher).joinedload(Teacher.user),
            )
            .order_by(TimetableEntry.date, TimetableEntry.start_time, TimetableEntry.entry_id)
        )
    )


# ---------------------------------------------------------------- validation


def entry_facts(entry: TimetableEntry) -> EntryFacts:
    return EntryFacts(
        entry_id=entry.entry_id,
        course_id=entry.course_id,
        course_code=entry.course.course_code,
        teacher_id=entry.teacher_id,
        teacher_name=entry.teacher.name,
        room_id=entry.room_id,
        room_name=entry.room.room_name,
        room_capacity=entry.room.capacity,
        date=entry.date,
        day=entry.day,
        start=entry.start_time,
        end=entry.end_time,
    )


def check_context(
    db: Session, timetable: Timetable, entries: Sequence[TimetableEntry]
) -> CheckContext:
    course_ids = sorted({e.course_id for e in entries})
    teacher_ids = sorted({e.teacher_id for e in entries})
    return CheckContext(
        timetable_type=timetable.timetable_type,
        start_date=timetable.start_date,
        end_date=timetable.end_date,
        students_by_course=enrolled_students(db, course_ids),
        availability=teacher_availability(db, teacher_ids),
    )


def _coverage_gaps(
    db: Session, timetable: Timetable, entries: Sequence[TimetableEntry]
) -> list[ConflictItem]:
    """Courses of the semester that are missing classes or an exam."""
    scheduled: dict[int, int] = defaultdict(int)
    for entry in entries:
        scheduled[entry.course_id] += 1
    gaps: list[ConflictItem] = []
    for course in db.scalars(
        select(Course).where(
            Course.department_id == timetable.department_id, Course.semester == timetable.semester
        )
    ):
        have = scheduled.get(course.course_id, 0)
        if timetable.timetable_type is TimetableType.EXAMINATION:
            if have == 0:
                gaps.append(
                    ConflictItem(
                        ConflictType.TIME_SLOT, f"{course.course_code} has no exam scheduled."
                    )
                )
        elif have < course.weekly_sessions:
            gaps.append(
                ConflictItem(
                    ConflictType.TIME_SLOT,
                    f"{course.course_code} has {have} of {course.weekly_sessions} "
                    "weekly classes scheduled.",
                )
            )
    return gaps


def conflict_report(
    db: Session, timetable: Timetable, unresolved: Sequence[ConflictItem] | None = None
) -> list[ConflictItem]:
    """All conflicts of a saved timetable: checker results plus missing sessions.

    `unresolved` (from generation) explains *why* sessions are missing; when given, it replaces
    the generic coverage messages."""
    entries = entries_of(db, timetable)
    found = check_entries([entry_facts(e) for e in entries], check_context(db, timetable, entries))
    found.extend(unresolved if unresolved is not None else _coverage_gaps(db, timetable, entries))
    return found


def validate(db: Session, user: User, timetable_id: int) -> tuple[Timetable, list[ConflictItem]]:
    timetable = get_timetable(db, user, timetable_id)
    if user.role is Role.TEACHER:
        raise NotFoundError("This timetable was not found.")
    return timetable, conflict_report(db, timetable)


def my_timetable(
    db: Session, user: User, timetable_type: TimetableType
) -> list[tuple[Timetable, list[TimetableEntry]]]:
    """My Timetable (FR-53, FR-54): for every semester, the latest PUBLISHED version of the
    teacher's department, with only the teacher's own entries. Semesters the teacher does not
    teach in are left out; drafts and older versions never appear."""
    if user.teacher is None or user.department_id is None:
        raise NotFoundError("Your account is not linked to a teacher record.")
    published = db.scalars(
        select(Timetable)
        .where(
            Timetable.department_id == user.department_id,
            Timetable.timetable_type == timetable_type,
            Timetable.status == TimetableStatus.PUBLISHED,
        )
        .order_by(Timetable.semester, Timetable.version.desc())
    )
    latest: dict[int, Timetable] = {}
    for timetable in published:
        latest.setdefault(timetable.semester, timetable)
    own = user.teacher.teacher_id
    result = []
    for timetable in latest.values():
        entries = [e for e in entries_of(db, timetable) if e.teacher_id == own]
        if entries:
            result.append((timetable, entries))
    if not result and latest:
        # Published, but none of the teacher's classes: return the newest timetable with no
        # entries, so the page can say "no classes" instead of "nothing published yet".
        newest = max(latest.values(), key=lambda t: t.published_at or t.created_at)
        result.append((newest, []))
    return result
