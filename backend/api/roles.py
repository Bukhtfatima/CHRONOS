"""Role shortcuts for route signatures, plus the list-to-page helper."""

from collections.abc import Sequence
from typing import Annotated, Any

from fastapi import Depends
from pydantic import BaseModel

from backend.api.deps import require_role
from backend.app.models import Role, User
from backend.app.schemas.common import Page, PageParams

AdminUser = Annotated[User, Depends(require_role(Role.ADMINISTRATOR))]
AdminOrHead = Annotated[User, Depends(require_role(Role.ADMINISTRATOR, Role.DEPARTMENT_HEAD))]
AnyStaff = Annotated[
    User, Depends(require_role(Role.ADMINISTRATOR, Role.DEPARTMENT_HEAD, Role.TEACHER))
]
Paging = Annotated[PageParams, Depends()]


def to_page[T: BaseModel](
    schema: type[T], items: Sequence[Any], total: int, params: PageParams
) -> Page[T]:
    return Page[T](
        items=[schema.model_validate(item) for item in items],
        total=total,
        page=params.page,
        page_size=params.page_size,
    )
