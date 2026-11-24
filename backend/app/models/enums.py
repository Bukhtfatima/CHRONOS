"""Enumerations shared by models and schemas. Values match frontend/src/types exactly."""

from enum import StrEnum


class Role(StrEnum):
    ADMINISTRATOR = "ADMINISTRATOR"
    DEPARTMENT_HEAD = "DEPARTMENT_HEAD"
    TEACHER = "TEACHER"


class Weekday(StrEnum):
    MONDAY = "MONDAY"
    TUESDAY = "TUESDAY"
    WEDNESDAY = "WEDNESDAY"
    THURSDAY = "THURSDAY"
    FRIDAY = "FRIDAY"
    SATURDAY = "SATURDAY"


class RoomType(StrEnum):
    LECTURE = "LECTURE"
    LAB = "LAB"
    EXAM_HALL = "EXAM_HALL"


class TimetableType(StrEnum):
    CLASS = "CLASS"
    EXAMINATION = "EXAMINATION"


class TimetableStatus(StrEnum):
    DRAFT = "DRAFT"
    PENDING_APPROVAL = "PENDING_APPROVAL"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    PUBLISHED = "PUBLISHED"


class ApprovalDecision(StrEnum):
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


class CorrectionStatus(StrEnum):
    PENDING = "PENDING"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"


class CorrectionChangeType(StrEnum):
    DAY_OR_TIME = "DAY_OR_TIME"
    ROOM = "ROOM"
    OTHER = "OTHER"


class ImportStatus(StrEnum):
    COMPLETED = "COMPLETED"
    NEEDS_FIXES = "NEEDS_FIXES"
    REJECTED = "REJECTED"
