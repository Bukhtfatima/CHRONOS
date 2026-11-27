"""Academic data CRUD (FR-06 – FR-13): /api/departments, /api/students, /api/teachers,
/api/courses, /api/rooms, /api/enrollments. Writes are for administrators only (NFR-16)."""

from typing import Annotated

from fastapi import APIRouter, Path, Query, Response, status

from backend.api.deps import DbSession
from backend.api.roles import AdminOrHead, AdminUser, AnyStaff, Paging, to_page
from backend.app.schemas import academic as s
from backend.app.schemas.common import Page
from backend.services import academic as service

IdPath = Annotated[str, Path(min_length=1, max_length=20)]
IntId = Annotated[int, Path(ge=1)]
NO_CONTENT = status.HTTP_204_NO_CONTENT


def _no_content() -> Response:
    return Response(status_code=NO_CONTENT)


# ---------------------------------------------------------------- departments

departments = APIRouter(prefix="/departments", tags=["departments"])


@departments.get("", response_model=Page[s.DepartmentOut])
def list_departments(db: DbSession, user: AnyStaff, params: Paging) -> Page[s.DepartmentOut]:
    return to_page(s.DepartmentOut, *service.list_departments(db, params), params)


@departments.post("", response_model=s.DepartmentOut, status_code=status.HTTP_201_CREATED)
def create_department(db: DbSession, user: AdminUser, body: s.DepartmentCreate) -> s.DepartmentOut:
    return s.DepartmentOut.model_validate(service.create_department(db, body))


@departments.patch("/{department_id}", response_model=s.DepartmentOut)
def update_department(
    db: DbSession, user: AdminUser, department_id: IntId, body: s.DepartmentUpdate
) -> s.DepartmentOut:
    return s.DepartmentOut.model_validate(service.update_department(db, department_id, body))


@departments.delete("/{department_id}", status_code=NO_CONTENT)
def delete_department(db: DbSession, user: AdminUser, department_id: IntId) -> Response:
    service.delete_department(db, department_id)
    return _no_content()


# ---------------------------------------------------------------- students

students = APIRouter(prefix="/students", tags=["students"])


@students.get("", response_model=Page[s.StudentOut])
def list_students(db: DbSession, user: AdminOrHead, params: Paging) -> Page[s.StudentOut]:
    return to_page(s.StudentOut, *service.list_students(db, user, params), params)


@students.get("/{student_id}", response_model=s.StudentOut)
def get_student(db: DbSession, user: AdminOrHead, student_id: IdPath) -> s.StudentOut:
    return s.StudentOut.model_validate(service.get_student(db, user, student_id.upper()))


@students.post("", response_model=s.StudentOut, status_code=status.HTTP_201_CREATED)
def create_student(db: DbSession, user: AdminUser, body: s.StudentCreate) -> s.StudentOut:
    return s.StudentOut.model_validate(service.create_student(db, body))


@students.patch("/{student_id}", response_model=s.StudentOut)
def update_student(
    db: DbSession, user: AdminUser, student_id: IdPath, body: s.StudentUpdate
) -> s.StudentOut:
    return s.StudentOut.model_validate(service.update_student(db, student_id.upper(), body))


@students.delete("/{student_id}", status_code=NO_CONTENT)
def delete_student(db: DbSession, user: AdminUser, student_id: IdPath) -> Response:
    service.delete_student(db, student_id.upper())
    return _no_content()


# ---------------------------------------------------------------- teachers

teachers = APIRouter(prefix="/teachers", tags=["teachers"])


@teachers.get("", response_model=Page[s.TeacherOut])
def list_teachers(db: DbSession, user: AnyStaff, params: Paging) -> Page[s.TeacherOut]:
    return to_page(s.TeacherOut, *service.list_teachers(db, user, params), params)


@teachers.get("/{teacher_id}", response_model=s.TeacherOut)
def get_teacher(db: DbSession, user: AnyStaff, teacher_id: IdPath) -> s.TeacherOut:
    return s.TeacherOut.model_validate(service.get_teacher(db, user, teacher_id.upper()))


@teachers.post("", response_model=s.TeacherOut, status_code=status.HTTP_201_CREATED)
def create_teacher(db: DbSession, user: AdminUser, body: s.TeacherCreate) -> s.TeacherOut:
    return s.TeacherOut.model_validate(service.create_teacher(db, body))


@teachers.patch("/{teacher_id}", response_model=s.TeacherOut)
def update_teacher(
    db: DbSession, user: AdminUser, teacher_id: IdPath, body: s.TeacherUpdate
) -> s.TeacherOut:
    return s.TeacherOut.model_validate(service.update_teacher(db, teacher_id.upper(), body))


@teachers.delete("/{teacher_id}", status_code=NO_CONTENT)
def delete_teacher(db: DbSession, user: AdminUser, teacher_id: IdPath) -> Response:
    service.delete_teacher(db, teacher_id.upper())
    return _no_content()


# ---------------------------------------------------------------- courses

courses = APIRouter(prefix="/courses", tags=["courses"])


@courses.get("", response_model=Page[s.CourseOut])
def list_courses(db: DbSession, user: AnyStaff, params: Paging) -> Page[s.CourseOut]:
    return to_page(s.CourseOut, *service.list_courses(db, user, params), params)


@courses.get("/{course_id}", response_model=s.CourseOut)
def get_course(db: DbSession, user: AnyStaff, course_id: IntId) -> s.CourseOut:
    return s.CourseOut.model_validate(service.get_course(db, user, course_id))


@courses.post("", response_model=s.CourseOut, status_code=status.HTTP_201_CREATED)
def create_course(db: DbSession, user: AdminUser, body: s.CourseCreate) -> s.CourseOut:
    return s.CourseOut.model_validate(service.create_course(db, body))


@courses.patch("/{course_id}", response_model=s.CourseOut)
def update_course(
    db: DbSession, user: AdminUser, course_id: IntId, body: s.CourseUpdate
) -> s.CourseOut:
    return s.CourseOut.model_validate(service.update_course(db, course_id, body))


@courses.delete("/{course_id}", status_code=NO_CONTENT)
def delete_course(db: DbSession, user: AdminUser, course_id: IntId) -> Response:
    service.delete_course(db, course_id)
    return _no_content()


# ---------------------------------------------------------------- rooms (classrooms and labs)

rooms = APIRouter(prefix="/rooms", tags=["rooms"])


@rooms.get("", response_model=Page[s.ClassroomOut])
def list_rooms(db: DbSession, user: AnyStaff, params: Paging) -> Page[s.ClassroomOut]:
    return to_page(s.ClassroomOut, *service.list_rooms(db, params), params)


@rooms.get("/{room_id}", response_model=s.ClassroomOut)
def get_room(db: DbSession, user: AnyStaff, room_id: IdPath) -> s.ClassroomOut:
    return s.ClassroomOut.model_validate(service.get_room(db, room_id.upper()))


@rooms.post("", response_model=s.ClassroomOut, status_code=status.HTTP_201_CREATED)
def create_room(db: DbSession, user: AdminUser, body: s.ClassroomCreate) -> s.ClassroomOut:
    return s.ClassroomOut.model_validate(service.create_room(db, body))


@rooms.patch("/{room_id}", response_model=s.ClassroomOut)
def update_room(
    db: DbSession, user: AdminUser, room_id: IdPath, body: s.ClassroomUpdate
) -> s.ClassroomOut:
    return s.ClassroomOut.model_validate(service.update_room(db, room_id.upper(), body))


@rooms.delete("/{room_id}", status_code=NO_CONTENT)
def delete_room(db: DbSession, user: AdminUser, room_id: IdPath) -> Response:
    service.delete_room(db, room_id.upper())
    return _no_content()


# ---------------------------------------------------------------- academic sessions (FR-09)

sessions = APIRouter(prefix="/sessions", tags=["academic sessions"])


@sessions.get("", response_model=Page[s.AcademicSessionOut])
def list_sessions(db: DbSession, user: AnyStaff, params: Paging) -> Page[s.AcademicSessionOut]:
    """Every role reads sessions (the Generate page offers them); only Administrators edit."""
    return to_page(s.AcademicSessionOut, *service.list_sessions(db, params), params)


@sessions.get("/{session_id}", response_model=s.AcademicSessionOut)
def get_session(db: DbSession, user: AnyStaff, session_id: IntId) -> s.AcademicSessionOut:
    return s.AcademicSessionOut.model_validate(service.get_session(db, session_id))


@sessions.post("", response_model=s.AcademicSessionOut, status_code=status.HTTP_201_CREATED)
def create_session(
    db: DbSession, user: AdminUser, body: s.AcademicSessionCreate
) -> s.AcademicSessionOut:
    return s.AcademicSessionOut.model_validate(service.create_session(db, body))


@sessions.patch("/{session_id}", response_model=s.AcademicSessionOut)
def update_session(
    db: DbSession, user: AdminUser, session_id: IntId, body: s.AcademicSessionUpdate
) -> s.AcademicSessionOut:
    return s.AcademicSessionOut.model_validate(service.update_session(db, session_id, body))


@sessions.delete("/{session_id}", status_code=NO_CONTENT)
def delete_session(db: DbSession, user: AdminUser, session_id: IntId) -> Response:
    service.delete_session(db, session_id)
    return _no_content()


# ---------------------------------------------------------------- enrollments

enrollments = APIRouter(prefix="/enrollments", tags=["enrollments"])


@enrollments.get("", response_model=Page[s.EnrollmentOut])
def list_enrollments(
    db: DbSession,
    user: AdminOrHead,
    params: Paging,
    student_id: Annotated[str | None, Query(max_length=20)] = None,
    course_id: Annotated[int | None, Query(ge=1)] = None,
) -> Page[s.EnrollmentOut]:
    return to_page(
        s.EnrollmentOut,
        *service.list_enrollments(db, user, params, student_id, course_id),
        params,
    )


@enrollments.get("/{enrollment_id}", response_model=s.EnrollmentOut)
def get_enrollment(db: DbSession, user: AdminUser, enrollment_id: IntId) -> s.EnrollmentOut:
    return s.EnrollmentOut.model_validate(service.get_enrollment(db, enrollment_id))


@enrollments.post("", response_model=s.EnrollmentOut, status_code=status.HTTP_201_CREATED)
def create_enrollment(db: DbSession, user: AdminUser, body: s.EnrollmentCreate) -> s.EnrollmentOut:
    return s.EnrollmentOut.model_validate(service.create_enrollment(db, body))


@enrollments.patch("/{enrollment_id}", response_model=s.EnrollmentOut)
def update_enrollment(
    db: DbSession, user: AdminUser, enrollment_id: IntId, body: s.EnrollmentUpdate
) -> s.EnrollmentOut:
    return s.EnrollmentOut.model_validate(service.update_enrollment(db, enrollment_id, body))


@enrollments.delete("/{enrollment_id}", status_code=NO_CONTENT)
def delete_enrollment(db: DbSession, user: AdminUser, enrollment_id: IntId) -> Response:
    service.delete_enrollment(db, enrollment_id)
    return _no_content()


routers = [departments, students, teachers, courses, rooms, sessions, enrollments]
