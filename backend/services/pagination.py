"""One query helper for every paginated list endpoint."""

from typing import Any

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from backend.app.schemas.common import PageParams


def paginate(db: Session, stmt: Select[Any], params: PageParams) -> tuple[list[Any], int]:
    """Returns (items of the requested page, total matching rows). `stmt` must be ordered."""
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    items = list(db.scalars(stmt.offset(params.offset).limit(params.page_size)).unique())
    return items, total


def like(term: str) -> str:
    """A safe ILIKE pattern: the user's % and _ are matched literally."""
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"
