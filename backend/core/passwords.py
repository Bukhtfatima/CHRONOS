"""Password hashing with Argon2id (NFR-15) and the shared password rule."""

import re

from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

# Argon2id with pwdlib's recommended parameters (memory-hard, OWASP compliant).
_hasher = PasswordHash((Argon2Hasher(),))

# NFR-15: at least 8 characters, 1 uppercase, 1 lowercase and 1 number.
PASSWORD_RULE = re.compile(r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$")
# An error message shown to users, not a password.
PASSWORD_RULE_MESSAGE = (
    "Password must be 8–128 characters with at least one uppercase letter, "  # noqa: S105
    "one lowercase letter and one number."
)


def is_strong_password(password: str) -> bool:
    return bool(PASSWORD_RULE.fullmatch(password))


def hash_password(password: str) -> str:
    if not is_strong_password(password):
        raise ValueError(PASSWORD_RULE_MESSAGE)
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Constant-time check. Never raises on a malformed hash."""
    try:
        return _hasher.verify(password, password_hash)
    except Exception:
        return False


def verify_and_update(password: str, password_hash: str) -> tuple[bool, str | None]:
    """Checks the password; also returns a new hash when the stored one uses outdated
    parameters (so hashes are upgraded silently at the next login)."""
    try:
        return _hasher.verify_and_update(password, password_hash)
    except Exception:
        return False, None


# A real hash of a random password, used to keep login timing the same when the
# email does not exist (no account probing).
DUMMY_HASH = _hasher.hash("Dummy-Password-For-Timing-1")
