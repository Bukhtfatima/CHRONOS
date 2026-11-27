"""All SQLAlchemy models. Importing this package registers every table on Base.metadata."""

from backend.app.models.academic import (
    AcademicSession,
    Classroom,
    Course,
    Enrollment,
    Student,
    Teacher,
    TeacherAvailability,
)
from backend.app.models.enums import (
    ApprovalDecision,
    CorrectionChangeType,
    CorrectionStatus,
    ImportStatus,
    Role,
    RoomType,
    TimetableStatus,
    TimetableType,
    Weekday,
)
from backend.app.models.people import Department, User
from backend.app.models.requests import (
    ChangeHistory,
    CorrectionRequest,
    ImportBatch,
    ImportHistory,
)
from backend.app.models.timetables import Approval, Timetable, TimetableEntry

__all__ = [
    "AcademicSession",
    "Approval",
    "ApprovalDecision",
    "ChangeHistory",
    "Classroom",
    "CorrectionChangeType",
    "CorrectionRequest",
    "CorrectionStatus",
    "Course",
    "Department",
    "Enrollment",
    "ImportBatch",
    "ImportHistory",
    "ImportStatus",
    "Role",
    "RoomType",
    "Student",
    "Teacher",
    "TeacherAvailability",
    "Timetable",
    "TimetableEntry",
    "TimetableStatus",
    "TimetableType",
    "User",
    "Weekday",
]
