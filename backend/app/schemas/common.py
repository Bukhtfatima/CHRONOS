"""Shared schema pieces: strict models, pagination and 24-hour times ("HH:MM")."""

import re
from datetime import time
from typing import Annotated

from fastapi import Query
from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, PlainSerializer

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100

_TIME_24 = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


class StrictModel(BaseModel):
    """Request bodies: unknown fields and silent type coercion are rejected."""

    model_config = ConfigDict(extra="forbid", strict=True)


class ApiModel(BaseModel):
    """Response models built from ORM objects."""

    model_config = ConfigDict(from_attributes=True)


def _parse_time24(value: object) -> object:
    if isinstance(value, time):
        return value
    if isinstance(value, str):
        match = _TIME_24.fullmatch(value.strip())
        if match:
            return time(int(match[1]), int(match[2]))
    raise ValueError("Use a 24-hour time in HH:MM format, e.g. 08:30.")


# "08:30" in and out (the database stores TIME; the frontend uses "HH:MM" strings).
Time24 = Annotated[
    time,
    BeforeValidator(_parse_time24),
    # Only when sending JSON; inside the server the value stays a real time.
    PlainSerializer(lambda value: value.strftime("%H:%M"), return_type=str, when_used="json"),
]


def _clean_text(value: str) -> str:
    value = " ".join(value.split())
    if not value:
        raise ValueError("This field is required.")
    return value


def Text(max_length: int, min_length: int = 1):  # noqa: N802 - reads like a type
    """A trimmed, single-spaced text field with length limits."""
    return Annotated[
        str,
        Field(max_length=max_length * 2),  # raw input limit before cleaning
        AfterValidator(_clean_text),
        AfterValidator(_length(min_length, max_length)),
    ]


def _length(min_length: int, max_length: int):  # type: ignore[no-untyped-def]
    def check(value: str) -> str:
        if not min_length <= len(value) <= max_length:
            raise ValueError(f"Use {min_length}–{max_length} characters.")
        return value

    return check


def Code(pattern: str, message: str, max_length: int = 20):  # noqa: N802
    """An identifier such as S-0001 or SE-361, stored in upper case."""
    regex = re.compile(pattern)

    def check(value: str) -> str:
        value = value.strip().upper()
        if not regex.fullmatch(value):
            raise ValueError(message)
        return value

    return Annotated[str, Field(min_length=1, max_length=max_length), AfterValidator(check)]


class PageParams:
    """?page=1&page_size=20&search=…&department_id=… (shared by every list endpoint)."""

    def __init__(
        self,
        page: Annotated[int, Query(ge=1, le=100_000)] = 1,
        page_size: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
        search: Annotated[str | None, Query(max_length=100)] = None,
        department_id: Annotated[int | None, Query(ge=1)] = None,
    ) -> None:
        self.page = page
        self.page_size = page_size
        self.search = (search or "").strip() or None
        self.department_id = department_id

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


class Page[T](BaseModel):
    """Paginated list: { items, total, page, page_size } (frontend type Paginated<T>)."""

    items: list[T]
    total: int
    page: int
    page_size: int
