"""Column type helpers."""

from enum import StrEnum

from sqlalchemy import Enum

_ENUM_TYPES: dict[str, Enum] = {}


def pg_enum(enum_cls: type[StrEnum], name: str) -> Enum:
    """A native PostgreSQL enum that stores the enum *values* (e.g. 'DEPARTMENT_HEAD').

    The same object is returned for the same name, so a type used by several tables
    (weekday, user_role) is created only once.
    """
    existing = _ENUM_TYPES.get(name)
    if existing is not None:
        if existing.enum_class is not enum_cls:
            raise ValueError(f"Enum type name {name!r} is already used by another enum")
        return existing
    created = Enum(
        enum_cls,
        name=name,
        values_callable=lambda members: [m.value for m in members],
        validate_strings=True,
    )
    _ENUM_TYPES[name] = created
    return created
