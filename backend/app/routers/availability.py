"""/api/availability – teacher availability (FR-12, FR-60)."""

from typing import Annotated

from fastapi import APIRouter, Path, Query, Response, status

from backend.api.deps import DbSession
from backend.api.roles import AdminUser, AnyStaff, Paging, to_page
from backend.app.models import Role
from backend.app.schemas import academic as s
from backend.app.schemas.common import Page
from backend.services import availability as service
from backend.services.errors import ForbiddenError

router = APIRouter(prefix="/availability", tags=["availability"])
IntId = Annotated[int, Path(ge=1)]


@router.get("", response_model=Page[s.AvailabilityOut])
def list_availability(
    db: DbSession,
    user: AnyStaff,
    params: Paging,
    teacher_id: Annotated[str | None, Query(max_length=20)] = None,
) -> Page[s.AvailabilityOut]:
    """Teachers only ever get their own periods, whatever filter they send."""
    return to_page(
        s.AvailabilityOut, *service.list_availability(db, user, params, teacher_id), params
    )


@router.put("", response_model=list[s.AvailabilityOut])
def replace_availability(
    db: DbSession, user: AnyStaff, body: s.ReplaceAvailabilityRequest
) -> list[s.AvailabilityOut]:
    """The "Submit availability" button: replaces all periods of one teacher.

    Teachers may only replace their own; administrators anyone's."""
    if user.role is Role.DEPARTMENT_HEAD:
        raise ForbiddenError()
    rows = service.replace_availability(db, user, body)
    return [s.AvailabilityOut.model_validate(row) for row in rows]


@router.get("/{availability_id}", response_model=s.AvailabilityOut)
def get_availability(db: DbSession, user: AnyStaff, availability_id: IntId) -> s.AvailabilityOut:
    return s.AvailabilityOut.model_validate(service.get_availability(db, user, availability_id))


@router.post("", response_model=s.AvailabilityOut, status_code=status.HTTP_201_CREATED)
def create_availability(
    db: DbSession, user: AdminUser, body: s.AvailabilityCreate
) -> s.AvailabilityOut:
    return s.AvailabilityOut.model_validate(service.create_availability(db, body))


@router.patch("/{availability_id}", response_model=s.AvailabilityOut)
def update_availability(
    db: DbSession, user: AdminUser, availability_id: IntId, body: s.AvailabilityUpdate
) -> s.AvailabilityOut:
    return s.AvailabilityOut.model_validate(service.update_availability(db, availability_id, body))


@router.delete("/{availability_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_availability(db: DbSession, user: AdminUser, availability_id: IntId) -> Response:
    service.delete_availability(db, availability_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
