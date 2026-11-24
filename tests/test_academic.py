"""Academic data CRUD (FR-06 – FR-13), availability (FR-12, FR-60) and role scoping (NFR-16)."""

from sqlalchemy.orm import Session

from backend.app.models import Department, Student, User
from tests.helpers import make_teacher


def student_body(student_id: str = "S-0001", department_id: int = 1, **extra):  # type: ignore[no-untyped-def]
    return {
        "student_id": student_id,
        "roll_number": f"2023-SE-{student_id[-3:]}",
        "name": "Ayesha Siddiqui",
        "department_id": department_id,
        "program": "BS Software Engineering",
        "semester": 6,
        **extra,
    }


# ---------------------------------------------------------------- departments


def test_departments_crud_and_rules(
    api, admin: User, teacher: User, department: Department
) -> None:  # type: ignore[no-untyped-def]
    a = api(admin)
    created = a.post("/api/departments", json={"department_name": "  Information   Technology "})
    assert created.status_code == 201
    assert created.json()["department_name"] == "Information Technology"  # spaces cleaned
    assert (
        a.post("/api/departments", json={"department_name": "Information Technology"}).status_code
        == 409
    )

    listing = api(teacher).get("/api/departments").json()  # every role can read departments
    assert listing["total"] == 2 and listing["page"] == 1 and listing["page_size"] == 20
    assert (
        api(teacher).post("/api/departments", json={"department_name": "Hack"}).status_code == 403
    )

    renamed = a.patch(
        f"/api/departments/{created.json()['department_id']}", json={"department_name": "IT"}
    )
    assert renamed.json()["department_name"] == "IT"
    assert a.delete(f"/api/departments/{created.json()['department_id']}").status_code == 204
    # A department that still has people cannot be deleted.
    in_use = a.delete(f"/api/departments/{department.department_id}")
    assert in_use.status_code == 409
    assert in_use.json() == {
        "detail": "This record is still used by other data, so it cannot be deleted."
    }


# ---------------------------------------------------------------- students


def test_students_crud_pagination_and_search(api, admin: User, department: Department) -> None:  # type: ignore[no-untyped-def]
    a = api(admin)
    for n in range(1, 26):
        body = student_body(f"S-{n:04d}", department.department_id, name=f"Student {n:02d}")
        assert a.post("/api/students", json=body).status_code == 201
    page2 = a.get("/api/students", params={"page": 2, "page_size": 10}).json()
    assert page2["total"] == 25 and len(page2["items"]) == 10
    assert page2["items"][0]["student_id"] == "S-0011"

    found = a.get("/api/students", params={"search": "student 07"}).json()
    assert [s["student_id"] for s in found["items"]] == ["S-0007"]
    assert a.get("/api/students", params={"search": "%"}).json()["total"] == 0  # literal match

    updated = a.patch("/api/students/s-0001", json={"semester": 7, "name": "Ayesha S."})
    assert updated.status_code == 200 and updated.json()["semester"] == 7
    assert a.get("/api/students/S-0001").json()["name"] == "Ayesha S."

    duplicate = a.post("/api/students", json=student_body("S-0001", department.department_id))
    assert duplicate.status_code == 409
    assert a.delete("/api/students/S-0001").status_code == 204
    assert a.get("/api/students/S-0001").status_code == 404


def test_student_validation_is_strict(api, admin: User, department: Department) -> None:  # type: ignore[no-untyped-def]
    a = api(admin)
    bad = [
        student_body(department_id=department.department_id, semester=9),
        student_body(department_id=department.department_id, semester="6"),  # no silent coercion
        student_body("S 0001", department.department_id),
        student_body(department_id=department.department_id, is_admin=True),  # unknown field
        student_body(department_id=999),  # department does not exist
    ]
    statuses = [a.post("/api/students", json=body).status_code for body in bad]
    assert statuses == [422, 422, 422, 422, 422]


def test_students_are_scoped_by_role(  # type: ignore[no-untyped-def]
    api,
    db: Session,
    admin: User,
    hod: User,
    teacher: User,
    department: Department,
    other_department: Department,
) -> None:
    db.add_all(
        [
            Student(**student_body("S-0001", department.department_id)),
            Student(
                **student_body("S-0002", other_department.department_id, roll_number="2023-CS-002")
            ),
        ]
    )
    db.flush()
    assert api(admin).get("/api/students").json()["total"] == 2
    head = api(hod)
    assert [s["student_id"] for s in head.get("/api/students").json()["items"]] == ["S-0001"]
    assert (
        head.get(
            "/api/students", params={"department_id": other_department.department_id}
        ).status_code
        == 403
    )
    assert head.get("/api/students/S-0002").status_code == 403
    assert (
        head.post(
            "/api/students", json=student_body("S-0003", department.department_id)
        ).status_code
        == 403
    )
    assert (
        api(teacher).get("/api/students").status_code == 403
    )  # teachers never see student records


# ---------------------------------------------------------------- teachers


def test_creating_a_teacher_creates_the_login_account(
    api, admin: User, department: Department
) -> None:  # type: ignore[no-untyped-def]
    a = api(admin)
    body = {
        "teacher_id": "t-002",
        "name": "Engr. Imran Chandio",
        "email": "Imran@usindh.edu.pk",
        "department_id": department.department_id,
        "designation": "Lecturer",
        "password": "Imran-Pass-2026",
    }
    created = a.post("/api/teachers", json=body)
    assert created.status_code == 201
    assert (
        created.json()["teacher_id"] == "T-002" and created.json()["name"] == "Engr. Imran Chandio"
    )

    # The new teacher can sign in and is recognised as T-002.
    login = a.sign_in_elsewhere("imran@usindh.edu.pk", "Imran-Pass-2026")
    assert login.json()["teacher_id"] == "T-002"

    assert (
        a.post("/api/teachers", json={**body, "teacher_id": "T-003"}).json()["detail"]
        == "An account with this email already exists."
    )
    assert a.post("/api/teachers", json={**body, "email": "x@usindh.edu.pk"}).status_code == 409


def test_teacher_without_password_cannot_sign_in_until_one_is_set(
    api, admin: User, department: Department
) -> None:  # type: ignore[no-untyped-def]
    a = api(admin)
    created = a.post(
        "/api/teachers",
        json={
            "teacher_id": "T-009",
            "name": "New Teacher",
            "email": "new@usindh.edu.pk",
            "department_id": department.department_id,
            "designation": "Lecturer",
        },
    ).json()
    attempt = a.sign_in_elsewhere("new@usindh.edu.pk", "Anything-123")
    assert attempt.status_code == 401
    assert (
        a.post(
            f"/api/users/{created['user_id']}/password", json={"password": "Fresh-Pass-2026"}
        ).status_code
        == 204
    )
    ok = a.sign_in_elsewhere("new@usindh.edu.pk", "Fresh-Pass-2026")
    assert ok.status_code == 200


def test_teacher_update_search_and_delete(
    api, db: Session, admin: User, teacher: User, department: Department
) -> None:  # type: ignore[no-untyped-def]
    a = api(admin)
    changed = a.patch(
        "/api/teachers/T-001",
        json={
            "name": "Dr. Rabia Abro",
            "designation": "Professor",
            "email": "rabia.abro@usindh.edu.pk",
        },
    )
    assert changed.json()["designation"] == "Professor"
    assert (
        a.get("/api/teachers", params={"search": "rabia"}).json()["items"][0]["teacher_id"]
        == "T-001"
    )
    assert a.delete("/api/teachers/T-001").status_code == 204
    assert db.get(User, teacher.user_id) is None  # the login account is removed too


# ---------------------------------------------------------------- courses, rooms, enrollments


def test_courses_with_scheduling_fields(
    api, admin: User, teacher: User, department: Department
) -> None:  # type: ignore[no-untyped-def]
    a = api(admin)
    body = {
        "course_code": "se-361",
        "course_title": "Software Construction",
        "department_id": department.department_id,
        "semester": 6,
    }
    created = a.post("/api/courses", json=body).json()
    assert created["course_code"] == "SE-361"
    assert (created["teacher_id"], created["weekly_sessions"], created["requires_lab"]) == (
        None,
        3,
        False,
    )

    assigned = a.patch(
        f"/api/courses/{created['course_id']}",
        json={"teacher_id": "T-001", "weekly_sessions": 4, "requires_lab": True},
    )
    assert assigned.json()["teacher_id"] == "T-001" and assigned.json()["requires_lab"] is True
    cleared = a.patch(f"/api/courses/{created['course_id']}", json={"teacher_id": None})
    assert cleared.json()["teacher_id"] is None and cleared.json()["weekly_sessions"] == 4

    assert (
        a.patch(f"/api/courses/{created['course_id']}", json={"teacher_id": "T-404"}).status_code
        == 404
    )
    assert a.post("/api/courses", json={**body, "course_code": "SOFT361"}).status_code == 422
    assert a.post("/api/courses", json=body).status_code == 409
    # A teacher sees the courses of their own department.
    assert api(teacher).get("/api/courses").json()["total"] == 1


def test_rooms_and_labs(api, admin: User) -> None:  # type: ignore[no-untyped-def]
    a = api(admin)
    lab = a.post(
        "/api/rooms",
        json={"room_id": "L-002", "room_name": "Lab 2", "capacity": 60, "room_type": "LAB"},
    )
    assert lab.status_code == 201 and lab.json()["room_type"] == "LAB"
    for bad in ({"capacity": 0}, {"capacity": "forty"}, {"room_type": "GARAGE"}):
        body = {
            "room_id": "R-1",
            "room_name": "Room 1",
            "capacity": 40,
            "room_type": "LECTURE",
            **bad,
        }
        assert a.post("/api/rooms", json=body).status_code == 422
    assert (
        a.post(
            "/api/rooms",
            json={"room_id": "L-003", "room_name": "Lab 2", "capacity": 40, "room_type": "LAB"},
        ).status_code
        == 409
    )
    assert a.patch("/api/rooms/L-002", json={"capacity": 45}).json()["capacity"] == 45


def test_enrollments(api, db: Session, admin: User, department: Department) -> None:  # type: ignore[no-untyped-def]
    a = api(admin)
    a.post("/api/students", json=student_body("S-0001", department.department_id))
    course = a.post(
        "/api/courses",
        json={
            "course_code": "SE-361",
            "course_title": "Software Construction",
            "department_id": department.department_id,
            "semester": 6,
        },
    ).json()
    created = a.post(
        "/api/enrollments", json={"student_id": "S-0001", "course_id": course["course_id"]}
    )
    assert created.status_code == 201
    again = a.post(
        "/api/enrollments", json={"student_id": "S-0001", "course_id": course["course_id"]}
    )
    assert (
        again.status_code == 409
        and again.json()["detail"] == "This student is already enrolled in this course."
    )
    assert (
        a.post(
            "/api/enrollments", json={"student_id": "S-0404", "course_id": course["course_id"]}
        ).status_code
        == 422
    )
    assert a.get("/api/enrollments", params={"student_id": "s-0001"}).json()["total"] == 1
    assert a.delete(f"/api/enrollments/{created.json()['enrollment_id']}").status_code == 204


# ---------------------------------------------------------------- availability


SLOTS = [
    {"day": "MONDAY", "start_time": "08:30", "end_time": "10:00"},
    {"day": "MONDAY", "start_time": "10:00", "end_time": "11:30"},
    {"day": "THURSDAY", "start_time": "13:30", "end_time": "15:00"},
]


def test_teacher_submits_and_reads_only_own_availability(  # type: ignore[no-untyped-def]
    api, db: Session, admin: User, hod: User, teacher: User, department: Department
) -> None:
    other = make_teacher(
        db, "T-002", "imran@usindh.edu.pk", department.department_id, "Engr. Imran Chandio"
    )
    me = api(teacher)
    saved = me.put("/api/availability", json={"teacher_id": "T-001", "slots": SLOTS})
    assert saved.status_code == 200
    assert saved.json()[0] | {"availability_id": 0} == {
        "availability_id": 0,
        "teacher_id": "T-001",
        "day": "MONDAY",
        "start_time": "08:30",
        "end_time": "10:00",
    }

    # Submitting again replaces everything.
    assert (
        len(me.put("/api/availability", json={"teacher_id": "T-001", "slots": SLOTS[:1]}).json())
        == 1
    )
    assert me.get("/api/availability").json()["total"] == 1
    # Other teachers' data is off limits.
    assert (
        me.put("/api/availability", json={"teacher_id": "T-002", "slots": SLOTS}).status_code == 403
    )
    assert me.get("/api/availability", params={"teacher_id": "T-002"}).status_code == 403
    api(other).put("/api/availability", json={"teacher_id": "T-002", "slots": SLOTS})
    assert me.get("/api/availability").json()["total"] == 1

    assert api(admin).get("/api/availability").json()["total"] == 4  # admins read all
    assert api(hod).get("/api/availability").json()["total"] == 4  # HOD: own department
    assert (
        api(hod).put("/api/availability", json={"teacher_id": "T-001", "slots": SLOTS}).status_code
        == 403
    )


def test_availability_validation(api, admin: User, teacher: User) -> None:  # type: ignore[no-untyped-def]
    me = api(teacher)
    overlap = [
        {"day": "MONDAY", "start_time": "08:30", "end_time": "10:30"},
        {"day": "MONDAY", "start_time": "10:00", "end_time": "11:30"},
    ]
    assert (
        me.put("/api/availability", json={"teacher_id": "T-001", "slots": overlap}).status_code
        == 422
    )
    bad_time = [{"day": "MONDAY", "start_time": "8.30", "end_time": "10:00"}]
    response = me.put("/api/availability", json={"teacher_id": "T-001", "slots": bad_time})
    assert response.status_code == 422 and "HH:MM" in response.text
    backwards = [{"day": "MONDAY", "start_time": "10:00", "end_time": "09:00"}]
    assert (
        me.put("/api/availability", json={"teacher_id": "T-001", "slots": backwards}).status_code
        == 422
    )

    # Administrators can manage single periods too.
    a = api(admin)
    created = a.post(
        "/api/availability",
        json={"teacher_id": "T-001", "day": "FRIDAY", "start_time": "08:30", "end_time": "10:00"},
    ).json()
    assert (
        a.patch(
            f"/api/availability/{created['availability_id']}", json={"end_time": "08:00"}
        ).status_code
        == 422
    )
    assert (
        a.patch(
            f"/api/availability/{created['availability_id']}", json={"end_time": "11:30"}
        ).json()["end_time"]
        == "11:30"
    )
    assert (
        me.post(
            "/api/availability",
            json={
                "teacher_id": "T-001",
                "day": "FRIDAY",
                "start_time": "12:00",
                "end_time": "13:00",
            },
        ).status_code
        == 403
    )
    assert a.delete(f"/api/availability/{created['availability_id']}").status_code == 204


def test_unauthenticated_requests_are_refused(client) -> None:  # type: ignore[no-untyped-def]
    for path in (
        "/api/students",
        "/api/teachers",
        "/api/rooms",
        "/api/availability",
        "/api/users",
        "/api/import/history",
    ):
        assert client.get(path).status_code == 401


def test_writes_need_admin(api, hod: User) -> None:  # type: ignore[no-untyped-def]
    head = api(hod)
    assert (
        head.post(
            "/api/rooms",
            json={"room_id": "R-1", "room_name": "Room 1", "capacity": 40, "room_type": "LECTURE"},
        ).status_code
        == 403
    )
    assert head.get("/api/rooms").status_code == 200


def test_oversized_requests_are_refused_before_reading(api, admin: User) -> None:  # type: ignore[no-untyped-def]
    a = api(admin)
    huge = {"department_name": "x" * (2 * 1024 * 1024)}
    response = a.post("/api/departments", json=huge)
    assert response.status_code == 413
    assert response.json() == {"detail": "The request is too large."}
