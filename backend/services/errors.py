"""Domain errors raised by services and turned into clean JSON by the API layer."""

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

# PostgreSQL error codes.
UNIQUE_VIOLATION = "23505"
FOREIGN_KEY_VIOLATION = "23503"
CHECK_VIOLATION = "23514"
NOT_NULL_VIOLATION = "23502"
EXCLUSION_VIOLATION = "23P01"  # e.g. overlapping academic sessions

DUPLICATE = "A record with this ID already exists."
IN_USE = "This record is still used by other data, so it cannot be deleted."
MISSING_RELATED = "A related record does not exist."
INVALID_VALUE = "One of the values is not allowed."


class ServiceError(Exception):
    status_code = 400
    detail = "The request could not be completed."

    def __init__(self, detail: str | None = None, *, extra: dict[str, Any] | None = None) -> None:
        super().__init__(detail or self.detail)
        if detail:
            self.detail = detail
        # Additional user-safe data for the response body (e.g. the conflicts of an edit).
        self.extra = extra or {}


class NotFoundError(ServiceError):
    status_code = 404
    detail = "We could not find what you were looking for."


class ConflictError(ServiceError):
    status_code = 409
    detail = "This change conflicts with existing data."


class ForbiddenError(ServiceError):
    status_code = 403
    detail = "You do not have permission to do that."


class InvalidDataError(ServiceError):
    status_code = 422
    detail = "Please check the information you entered and try again."


def _sqlstate(error: IntegrityError) -> str | None:
    return getattr(error.orig, "sqlstate", None)


@contextmanager
def saving(db: Session, *, duplicate: str = DUPLICATE, deleting: bool = False) -> Iterator[None]:
    """Commits the block's changes; maps database constraint errors to clean domain errors.

    Everything is rolled back on any error (NFR-08)."""
    try:
        yield
        db.commit()
    except IntegrityError as error:
        db.rollback()
        state = _sqlstate(error)
        if state in (UNIQUE_VIOLATION, EXCLUSION_VIOLATION):
            raise ConflictError(duplicate) from None
        if state in (FOREIGN_KEY_VIOLATION, NOT_NULL_VIOLATION) and deleting:
            raise ConflictError(IN_USE) from None
        if state == FOREIGN_KEY_VIOLATION:
            if deleting:
                raise ConflictError(IN_USE) from None
            raise InvalidDataError(MISSING_RELATED) from None
        raise InvalidDataError(INVALID_VALUE) from None
    except Exception:
        db.rollback()
        raise
