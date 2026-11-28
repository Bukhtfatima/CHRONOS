"""Login account management by administrators, and changing your own password."""

from sqlalchemy.orm import Session

from backend.app.models import Department, Role, User
from tests.helpers import PASSWORD, make_user


def test_admin_creates_department_head_and_admin_accounts(
    api, admin: User, department: Department
) -> None:  # type: ignore[no-untyped-def]
    a = api(admin)
    body = {
        "name": "Dr. Arifa Bhutto",
        "email": "Farhan@usindh.edu.pk",
        "role": "DEPARTMENT_HEAD",
        "department_id": department.department_id,
        "password": "Farhan-Pass-26",
    }
    created = a.post("/api/users", json=body)
    assert created.status_code == 201
    account = created.json()
    assert account["email"] == "farhan@usindh.edu.pk" and account["is_active"] is True
    assert "password" not in created.text and "hash" not in created.text

    signed_in = a.sign_in_elsewhere("farhan@usindh.edu.pk", "Farhan-Pass-26")
    assert signed_in.json()["role"] == "DEPARTMENT_HEAD"

    assert a.post("/api/users", json=body).status_code == 409
    no_department = {**body, "email": "x@usindh.edu.pk", "department_id": None}
    assert (
        a.post("/api/users", json=no_department).json()["detail"]
        == "A Department Head needs a department."
    )
    weak = a.post("/api/users", json={**body, "email": "y@usindh.edu.pk", "password": "weakpass"})
    assert weak.status_code == 422 and "weakpass" not in weak.text
    teacher_role = a.post(
        "/api/users", json={**body, "email": "z@usindh.edu.pk", "role": "TEACHER"}
    )
    assert teacher_role.status_code == 422

    listing = a.get("/api/users", params={"role": "DEPARTMENT_HEAD"}).json()
    assert [u["email"] for u in listing["items"]] == ["farhan@usindh.edu.pk"]


def test_only_admins_manage_accounts(api, hod: User, teacher: User) -> None:  # type: ignore[no-untyped-def]
    for user in (hod, teacher):
        assert api(user).get("/api/users").status_code == 403
        assert (
            api(user)
            .post(f"/api/users/{user.user_id}/password", json={"password": "New-Pass-2026"})
            .status_code
            == 403
        )


def test_deactivating_an_account_ends_its_sessions(api, admin: User, hod: User) -> None:  # type: ignore[no-untyped-def]
    head = api(hod)
    assert head.get("/api/auth/me").status_code == 200
    assert (
        api(admin).patch(f"/api/users/{hod.user_id}", json={"is_active": False}).json()["is_active"]
        is False
    )
    assert head.get("/api/auth/me").status_code == 401
    assert head.sign_in_elsewhere(hod.email, PASSWORD).status_code == 401


def test_administrators_cannot_lock_themselves_out(api, db: Session, admin: User) -> None:  # type: ignore[no-untyped-def]
    """Only an active admin can change accounts, so the last active admin could only be removed
    by themselves – which is refused (deactivating or demoting your own account)."""
    a = api(admin)
    own = a.patch(f"/api/users/{admin.user_id}", json={"is_active": False})
    assert own.status_code == 422 and "your own account" in own.json()["detail"]
    demote = a.patch(
        f"/api/users/{admin.user_id}", json={"role": "DEPARTMENT_HEAD", "department_id": 1}
    )
    assert demote.status_code == 422

    second = make_user(db, "second@usindh.edu.pk", Role.ADMINISTRATOR)
    other = api(second)
    assert a.patch(f"/api/users/{second.user_id}", json={"is_active": False}).status_code == 200
    assert other.get("/api/auth/me").status_code == 401  # their session ended


def test_reset_password_signs_the_account_out(api, admin: User, teacher: User) -> None:  # type: ignore[no-untyped-def]
    t = api(teacher)
    assert (
        api(admin)
        .post(f"/api/users/{teacher.user_id}/password", json={"password": "Reset-Pass-2026"})
        .status_code
        == 204
    )
    assert t.get("/api/auth/me").status_code == 401
    assert t.sign_in_elsewhere(teacher.email, PASSWORD).status_code == 401
    assert t.sign_in_elsewhere(teacher.email, "Reset-Pass-2026").status_code == 200


def test_change_own_password(api, teacher: User) -> None:  # type: ignore[no-untyped-def]
    t = api(teacher)
    wrong = t.post(
        "/api/auth/password",
        json={"current_password": "Wrong-Pass-1", "new_password": "Brand-New-2026"},
    )
    assert wrong.status_code == 422
    changed = t.post(
        "/api/auth/password", json={"current_password": PASSWORD, "new_password": "Brand-New-2026"}
    )
    assert changed.status_code == 200
    assert t.get("/api/auth/me").status_code == 200  # this session got a fresh cookie
    assert t.sign_in_elsewhere(teacher.email, "Brand-New-2026").status_code == 200


def test_admin_edits_name_email_and_department(  # type: ignore[no-untyped-def]
    api, db: Session, admin: User, hod: User, teacher: User, other_department: Department
) -> None:
    """The Users page "Edit" button: a new email signs in with the same password."""
    a = api(admin)
    old_email = hod.email
    changed = a.patch(
        f"/api/users/{hod.user_id}",
        json={"name": "Dr. Arifa Bhutto", "email": "Arifa.Bhutto@usindh.edu.pk"},
    )
    assert changed.status_code == 200
    assert changed.json()["email"] == "arifa.bhutto@usindh.edu.pk"
    assert a.sign_in_elsewhere("arifa.bhutto@usindh.edu.pk", PASSWORD).status_code == 200
    assert a.sign_in_elsewhere(old_email, PASSWORD).status_code == 401  # old email is gone

    taken = a.patch(f"/api/users/{hod.user_id}", json={"email": admin.email})
    assert taken.status_code == 409

    moved = a.patch(
        f"/api/users/{teacher.user_id}", json={"department_id": other_department.department_id}
    )
    assert moved.status_code == 200
    db.expire_all()
    # A teacher's department changes on the teacher record too.
    assert teacher.teacher is not None
    assert teacher.teacher.department_id == other_department.department_id
