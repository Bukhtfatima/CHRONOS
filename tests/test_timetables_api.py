"""/api/timetables: generate, list, detail and validate (FR-23 – FR-40, NFR-02, NFR-08)."""

import time
from datetime import time as clock

import pytest
from sqlalchemy import insert, select
from sqlalchemy.orm import Session

from backend.app.models import (
    ChangeHistory,
    Classroom,
    Course,
    Department,
    Enrollment,
    Role,
    RoomType,
    Student,
    Teacher,
    TeacherAvailability,
    TimetableEntry,
    User,
    Weekday,
)
from tests.helpers import make_department, make_teacher, make_user

CLASS = {
    "timetable_type": "CLASS",
    "semester": 6,
    "start_date": "2026-09-01",
    "end_date": "2027-01-15",
}
EXAM = {
    "timetable_type": "EXAMINATION",
    "semester": 6,
    "start_date": "2027-01-04",
    "end_date": "2027-01-15",
    "exam_duration_minutes": 120,
}


@pytest.fixture
def semester(db: Session, department: Department, teacher: User) -> Department:
    """Software Engineering, Semester 6: 4 courses, 4 teachers, 3 rooms, 40 students."""
    dep = department.department_id
    for n, name in [(2, "Engr. Imran Chandio"), (3, "Dr. Sana Memon"), (4, "Ms. Hina Soomro")]:
        make_teacher(db, f"T-00{n}", f"t{n}@usindh.edu.pk", dep, name)
    db.add_all(
        [
            Course(
                department_id=dep,
                course_code="SE-361",
                course_title="Software Construction",
                semester=6,
                teacher_id="T-001",
                weekly_sessions=3,
                requires_lab=True,
            ),
            Course(
                department_id=dep,
                course_code="CS-363",
                course_title="Database Systems",
                semester=6,
                teacher_id="T-002",
                weekly_sessions=3,
            ),
            Course(
                department_id=dep,
                course_code="SE-365",
                course_title="Web Engineering",
                semester=6,
                teacher_id="T-003",
                weekly_sessions=2,
            ),
            Course(
                department_id=dep,
                course_code="HU-366",
                course_title="Technical Writing",
                semester=6,
                teacher_id="T-004",
                weekly_sessions=2,
            ),
            Classroom(
                room_id="R-112", room_name="Room 112", capacity=60, room_type=RoomType.LECTURE
            ),
            Classroom(room_id="L-002", room_name="Lab 2", capacity=60, room_type=RoomType.LAB),
            Classroom(
                room_id="H-001", room_name="Exam Hall A", capacity=150, room_type=RoomType.EXAM_HALL
            ),
        ]
    )
    db.flush()
    db.add_all(
        Student(
            student_id=f"S-{n:04d}",
            roll_number=f"2023-SE-{n:03d}",
            name=f"Student {n}",
            department_id=dep,
            program="BS SE",
            semester=6,
        )
        for n in range(1, 41)
    )
    db.flush()
    db.add_all(
        Enrollment(student_id=f"S-{n:04d}", course_id=c.course_id)
        for n in range(1, 41)
        for c in db.scalars(select(Course))
    )
    # Engr. Amir Mal (T-001) can only teach Monday to Wednesday.
    db.add_all(
        TeacherAvailability(
            teacher_id="T-001", day=day, start_time=clock(8, 30), end_time=clock(15, 0)
        )
        for day in (Weekday.MONDAY, Weekday.TUESDAY, Weekday.WEDNESDAY)
    )
    db.flush()
    return department


def generate(api, user: User, department: Department, body=CLASS):  # type: ignore[no-untyped-def]
    return api(user).post(
        "/api/timetables/generate", json={**body, "department_id": department.department_id}
    )


# ---------------------------------------------------------------- generate


def test_generate_class_timetable(api, db: Session, hod: User, semester: Department) -> None:  # type: ignore[no-untyped-def]
    response = generate(api, hod, semester)
    assert response.status_code == 201
    body = response.json()
    timetable = body["timetable"]
    assert (timetable["status"], timetable["version"], timetable["timetable_type"]) == (
        "DRAFT",
        1,
        "CLASS",
    )
    assert body["conflicts"]["conflicts"] == []
    assert body["conflicts"]["counts"] == {
        "STUDENT": 0,
        "TEACHER": 0,
        "CLASSROOM": 0,
        "TIME_SLOT": 0,
        "CAPACITY": 0,
    }

    entries = body["entries"]
    assert len(entries) == 10  # 3 + 3 + 2 + 2 weekly classes
    first = entries[0]
    assert set(first) == {
        "entry_id",
        "timetable_id",
        "course_id",
        "teacher_id",
        "room_id",
        "date",
        "day",
        "start_time",
        "end_time",
        "course_code",
        "course_title",
        "teacher_name",
        "room_name",
    }
    assert first["start_time"] in {"08:30", "10:00", "12:00", "13:30"}
    lab_rooms = {e["room_name"] for e in entries if e["course_code"] == "SE-361"}
    assert lab_rooms == {"Lab 2"}
    assert {e["day"] for e in entries if e["teacher_id"] == "T-001"} <= {
        "MONDAY",
        "TUESDAY",
        "WEDNESDAY",
    }
    assert (
        next(e["teacher_name"] for e in entries if e["teacher_id"] == "T-001") == "Engr. Amir Mal"
    )

    history = db.scalar(
        select(ChangeHistory).where(ChangeHistory.timetable_id == timetable["timetable_id"])
    )
    assert history is not None and history.description == "Class timetable v1"
    assert (
        history.new_values["status"] == "Draft generated"
        and history.changed_by_role == Role.DEPARTMENT_HEAD
    )

    again = generate(api, hod, semester).json()
    assert again["timetable"]["version"] == 2  # a new draft never overwrites an older one


def test_generate_examination_timetable(api, hod: User, semester: Department) -> None:  # type: ignore[no-untyped-def]
    body = generate(api, hod, semester, EXAM).json()
    entries = body["entries"]
    assert body["conflicts"]["conflicts"] == []
    assert sorted(e["course_code"] for e in entries) == ["CS-363", "HU-366", "SE-361", "SE-365"]
    assert all("2027-01-04" <= e["date"] <= "2027-01-15" for e in entries)
    assert {(e["start_time"], e["end_time"]) for e in entries} <= {
        ("08:30", "10:30"),
        ("12:00", "14:00"),
    }
    assert body["timetable"]["exam_duration_minutes"] == 120
    # The whole cohort sits every exam, so no two exams share a sitting.
    sittings = [(e["date"], e["start_time"]) for e in entries]
    assert len(sittings) == len(set(sittings))


def test_unresolvable_data_is_reported_not_hidden(
    api, db: Session, hod: User, semester: Department
) -> None:  # type: ignore[no-untyped-def]
    db.add(
        Course(
            department_id=semester.department_id,
            course_code="SE-399",
            course_title="No Teacher",
            semester=6,
        )
    )
    db.flush()
    body = generate(api, hod, semester).json()
    assert body["timetable"]["status"] == "DRAFT"
    assert body["conflicts"]["counts"]["TEACHER"] == 1
    assert body["conflicts"]["conflicts"][0]["description"] == "SE-399 has no teacher assigned."


def test_generate_rules(
    api,
    db: Session,
    hod: User,
    admin: User,
    teacher: User,
    semester: Department,
    other_department: Department,
) -> None:  # type: ignore[no-untyped-def]
    assert generate(api, hod, other_department).status_code == 403  # own department only
    assert generate(api, admin, semester).status_code == 403  # Department Heads generate
    assert generate(api, teacher, semester).status_code == 403
    no_courses = generate(api, hod, semester, {**CLASS, "semester": 2})
    assert (
        no_courses.status_code == 422 and "no courses for Semester 2" in no_courses.json()["detail"]
    )
    backwards = generate(api, hod, semester, {**CLASS, "end_date": "2026-08-01"})
    assert backwards.status_code == 422
    long_exam = generate(api, hod, semester, {**EXAM, "exam_duration_minutes": 300})
    assert long_exam.status_code == 422


# ---------------------------------------------------------------- list, detail, validate


def test_list_and_detail_are_scoped(
    api, db: Session, hod: User, teacher: User, semester: Department, other_department: Department
) -> None:  # type: ignore[no-untyped-def]
    draft = generate(api, hod, semester).json()["timetable"]
    generate(api, hod, semester, EXAM)
    head = api(hod)
    assert len(head.get("/api/timetables").json()) == 2
    only_exams = head.get("/api/timetables", params={"timetable_type": "EXAMINATION"}).json()
    assert [t["timetable_type"] for t in only_exams] == ["EXAMINATION"]
    assert (
        head.get(f"/api/timetables/{draft['timetable_id']}").json()["timetable"]["timetable_id"]
        == draft["timetable_id"]
    )

    # Teachers never see drafts (FR-53): empty list, and the draft "does not exist".
    t = api(teacher)
    assert t.get("/api/timetables").json() == []
    assert t.get(f"/api/timetables/{draft['timetable_id']}").status_code == 404
    assert t.post(f"/api/timetables/{draft['timetable_id']}/validate").status_code == 404

    other_head = make_user(
        db, "hod.cs@usindh.edu.pk", Role.DEPARTMENT_HEAD, other_department.department_id
    )
    assert api(other_head).get(f"/api/timetables/{draft['timetable_id']}").status_code == 404
    assert api(other_head).get("/api/timetables").json() == []


def test_validate_finds_conflicts_after_a_bad_change(
    api, db: Session, hod: User, semester: Department
) -> None:  # type: ignore[no-untyped-def]
    draft = generate(api, hod, semester).json()
    head = api(hod)
    timetable_id = draft["timetable"]["timetable_id"]
    clean = head.post(f"/api/timetables/{timetable_id}/validate").json()
    assert clean["conflicts"] == [] and clean["timetable_id"] == timetable_id

    # Move one class on top of another (same slot, same room): the checker must notice.
    entries = db.scalars(
        select(TimetableEntry)
        .where(TimetableEntry.timetable_id == timetable_id)
        .order_by(TimetableEntry.entry_id)
    ).all()
    a, b = entries[0], next(e for e in entries if e.course_id != entries[0].course_id)
    b.date, b.day, b.start_time, b.end_time, b.room_id = (
        a.date,
        a.day,
        a.start_time,
        a.end_time,
        a.room_id,
    )
    db.flush()
    report = head.post(f"/api/timetables/{timetable_id}/validate").json()
    assert report["counts"]["STUDENT"] == 1 and report["counts"]["CLASSROOM"] == 1
    assert sorted(report["conflicts"][0]["entry_ids"]) == sorted([a.entry_id, b.entry_id])

    # A deleted class shows up as a missing session.
    db.delete(entries[-1])
    db.flush()
    gaps = head.post(f"/api/timetables/{timetable_id}/validate").json()
    assert (
        gaps["counts"]["TIME_SLOT"] == 1
        and "weekly classes scheduled" in gaps["conflicts"][-1]["description"]
    )


# ---------------------------------------------------------------- performance (NFR-02)


def test_generation_with_the_nfr02_dataset_within_60_seconds(api, db: Session) -> None:  # type: ignore[no-untyped-def]
    """500 students, 50 teachers, 30 rooms, 100 courses, end to end through the API."""
    dep = make_department(db, "Large Department")
    head = make_user(db, "large.hod@usindh.edu.pk", Role.DEPARTMENT_HEAD, dep.department_id)
    user_ids = db.scalars(
        insert(User).returning(User.user_id, sort_by_parameter_order=True),
        [
            {
                "name": f"Teacher {t}",
                "email": f"t{t}@large.edu.pk",
                "role": Role.TEACHER,
                "department_id": dep.department_id,
                "password_hash": "!",
            }
            for t in range(50)
        ],
    ).all()
    db.execute(
        insert(Teacher),
        [
            {
                "teacher_id": f"L-{t:03d}",
                "user_id": uid,
                "department_id": dep.department_id,
                "designation": "Lecturer",
            }
            for t, uid in enumerate(user_ids)
        ],
    )
    db.execute(
        insert(Classroom),
        [
            {
                "room_id": f"LR-{r:02d}",
                "room_name": f"Large Room {r}",
                "capacity": 60,
                "room_type": RoomType.LECTURE,
            }
            for r in range(20)
        ]
        + [
            {
                "room_id": f"LL-{r:02d}",
                "room_name": f"Large Lab {r}",
                "capacity": 60,
                "room_type": RoomType.LAB,
            }
            for r in range(10)
        ],
    )
    course_ids = db.scalars(
        insert(Course).returning(Course.course_id, sort_by_parameter_order=True),
        [
            {
                "department_id": dep.department_id,
                "course_code": f"LG-{c:03d}",
                "course_title": f"Course {c}",
                "semester": 6,
                "teacher_id": f"L-{c // 2:03d}",
                "weekly_sessions": 1 + c % 2,
                "requires_lab": c % 5 == 0,
            }
            for c in range(100)
        ],
    ).all()
    db.execute(
        insert(Student),
        [
            {
                "student_id": f"LS-{s:04d}",
                "roll_number": f"LG-{s:04d}",
                "name": f"Student {s}",
                "department_id": dep.department_id,
                "program": "BS",
                "semester": 6,
            }
            for s in range(500)
        ],
    )
    db.execute(
        insert(Enrollment),
        [
            {"student_id": f"LS-{s:04d}", "course_id": course_ids[c]}
            for s in range(500)
            for c in range((s // 50) * 10, (s // 50) * 10 + 10)
        ],
    )
    db.flush()

    started = time.perf_counter()
    response = api(head).post(
        "/api/timetables/generate", json={**CLASS, "department_id": dep.department_id}
    )
    elapsed = time.perf_counter() - started
    assert response.status_code == 201
    assert elapsed < 60, f"generation took {elapsed:.1f} s"
    body = response.json()
    assert len(body["entries"]) == 150
    assert body["conflicts"]["conflicts"] == []


# ---------------------------------------------------------------- semester cohort (FR-33)


def test_courses_without_enrollments_never_overlap_the_semester(  # type: ignore[no-untyped-def]
    api, db: Session, hod: User, semester: Department
) -> None:
    """A course whose enrollments were not entered yet is taken by the whole semester: it must
    not be placed at the same time as the semester's other classes (the reported bug)."""
    dep = semester.department_id
    db.add_all(
        [
            Course(department_id=dep, course_code="SE-518", course_title="Mobile App Development",
                   semester=6, teacher_id="T-003", weekly_sessions=2),
            Course(department_id=dep, course_code="SE-519", course_title="Mobile App Lab",
                   semester=6, teacher_id="T-003", weekly_sessions=1, requires_lab=True),
        ]
    )  # fmt: skip
    db.flush()

    response = generate(api, hod, semester)
    assert response.status_code == 201
    body = response.json()
    assert body["conflicts"]["conflicts"] == []
    slots: dict[tuple[str, str], list[str]] = {}
    for entry in body["entries"]:
        slots.setdefault((entry["day"], entry["start_time"]), []).append(entry["course_code"])
    together = {slot: codes for slot, codes in slots.items() if len(codes) > 1}
    assert together == {}, f"Semester 6 classes at the same time: {together}"
    assert {"SE-518", "SE-519"} <= {e["course_code"] for e in body["entries"]}


def test_conflict_check_reports_a_semester_overlap(  # type: ignore[no-untyped-def]
    api, db: Session, hod: User, semester: Department
) -> None:
    """Moving a no-enrollment course onto another class of the semester is refused."""
    dep = semester.department_id
    db.add(Course(department_id=dep, course_code="SE-518", course_title="Mobile App Development",
                  semester=6, teacher_id="T-003", weekly_sessions=1))  # fmt: skip
    db.flush()
    entries = generate(api, hod, semester).json()["entries"]
    mobile = next(e for e in entries if e["course_code"] == "SE-518")
    other = next(e for e in entries if e["course_code"] != "SE-518" and e["teacher_id"] != "T-003")
    moved = api(hod).patch(
        f"/api/timetable-entries/{mobile['entry_id']}",
        json={
            "date": other["date"],
            "start_time": other["start_time"],
            "end_time": other["end_time"],
        },
    )
    assert moved.status_code == 409
    assert any(c["conflict_type"] == "STUDENT" for c in moved.json()["conflicts"])
