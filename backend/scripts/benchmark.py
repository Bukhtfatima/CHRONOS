"""Measures the SRS performance targets NFR-01 to NFR-06 against a RUNNING CHRONOS server.

Run it only against a fresh, EMPTY installation made for this purpose. It refuses to run when
first-run setup is already done, so it can never touch real data:

    backend\\.venv\\Scripts\\python -m backend.scripts.benchmark --base-url http://127.0.0.1:8000/api

What it does, all through the public HTTP API:
  1. first-run setup, a department and a Department Head (random passwords, never printed)
  2. NFR-05  imports one workbook: 500 students, 50 teachers, 100 courses, 30 rooms and
             5,000 enrollments (5,680 records)
  3. NFR-02  generates the class timetable for that dataset (500/50/30/100)
  4. NFR-03  validates and saves one entry edit, and times one refused (conflicting) edit
  5. NFR-06  exports the timetable as Excel and PDF
  6. NFR-01  times the common read requests of every role one after another
  7. NFR-04  100 concurrent users (staff and public) reading for 30 seconds

Session cookies must work over the base URL: use http://127.0.0.1 with COOKIE_SECURE=false
on the server, or an https:// URL.
"""

import argparse
import io
import random
import secrets
import statistics
import sys
import threading
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import date, timedelta

import httpx
import openpyxl

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
DEPARTMENT = "Benchmark Department"
TARGETS = {
    "NFR-01": 3.0,
    "NFR-02": 60.0,
    "NFR-03": 3.0,
    "NFR-05": 10.0,
    "NFR-06": 10.0,
}


def strong_password() -> str:
    return f"Bm-{secrets.token_urlsafe(12)}9aA"


class Session:
    """One signed-in browser: its own cookies, CSRF header on writes."""

    def __init__(self, base_url: str) -> None:
        self.http = httpx.Client(base_url=base_url, timeout=120)

    def _headers(self) -> dict[str, str]:
        token = self.http.cookies.get("csrf_token")
        return {"X-CSRF-Token": token} if token else {}

    def get(self, url: str, **kw: object) -> httpx.Response:
        return self.http.get(url, **kw)  # type: ignore[arg-type]

    def send(self, method: str, url: str, **kw: object) -> httpx.Response:
        return self.http.request(method, url, headers=self._headers(), **kw)  # type: ignore[arg-type]


def ok(response: httpx.Response, *expected: int) -> httpx.Response:
    if response.status_code not in (expected or (200,)):
        raise SystemExit(
            f"{response.request.method} {response.request.url.path}: HTTP {response.status_code}"
        )
    return response


def timed(call: Callable[[], httpx.Response]) -> tuple[httpx.Response, float]:
    started = time.perf_counter()
    response = call()
    return response, time.perf_counter() - started


# ---------------------------------------------------------------- dataset


def workbook() -> bytes:
    """10 student groups of 50; each group takes 10 courses; 2 courses per teacher."""
    book = openpyxl.Workbook()
    book.remove(book.active)  # type: ignore[arg-type]
    sheets: dict[str, list[list[object]]] = {
        "Teachers": [["Teacher ID", "Name", "Department", "Designation", "Email"]]
        + [
            [f"T-{t:03d}", f"Teacher {t}", DEPARTMENT, "Lecturer", f"t{t}@benchmark.edu"]
            for t in range(50)
        ],
        "Students": [["Student ID", "Roll Number", "Name", "Department", "Semester"]]
        + [[f"S-{s:04d}", f"2023-BM-{s:03d}", f"Student {s}", DEPARTMENT, 6] for s in range(500)],
        "Courses": [
            [
                "Course Code",
                "Course Title",
                "Department",
                "Semester",
                "Teacher ID",
                "Weekly Sessions",
                "Needs Lab",
            ]
        ]
        + [
            [
                f"BM-{c:03d}",
                f"Course {c}",
                DEPARTMENT,
                6,
                f"T-{c // 2:03d}",
                1 + c % 2,
                "Yes" if c % 5 == 0 else "No",
            ]
            for c in range(100)
        ],
        "Classrooms": [["Room ID", "Room Name", "Capacity", "Room Type"]]
        + [[f"R-{r:03d}", f"Room {r}", 60, "LECTURE"] for r in range(20)]
        + [[f"L-{r:03d}", f"Lab {r}", 60, "LAB"] for r in range(10)],
        "Enrollments": [["Student ID", "Course Code"]]
        + [[f"S-{s:04d}", f"BM-{(s // 50) * 10 + k:03d}"] for s in range(500) for k in range(10)],
    }
    for name, rows in sheets.items():
        sheet = book.create_sheet(name)
        for row in rows:
            sheet.append(row)
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


# ---------------------------------------------------------------- load test


@dataclass
class LoadResult:
    durations: list[float] = field(default_factory=list)
    errors: int = 0
    lock: threading.Lock = field(default_factory=threading.Lock)

    def add(self, seconds: float, failed: bool) -> None:
        with self.lock:
            self.durations.append(seconds)
            self.errors += failed


def percentile(values: list[float], share: float) -> float:
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(len(ordered) * share))]


def load_test(
    base_url: str,
    cookies: list[httpx.Cookies],
    paths: list[list[str]],
    users: int,
    seconds: float,
    think: float,
) -> LoadResult:
    """`users` virtual users loop over their role's read requests for `seconds`, pausing a
    random 0.5x to 1.5x `think` seconds between requests like a person reading the page
    (think=0: back-to-back requests, a stress test)."""
    result = LoadResult()
    stop_at = time.perf_counter() + seconds

    def user(index: int) -> None:
        role = index % len(paths)
        pause = random.Random(index)  # noqa: S311 - pause jitter, not security
        with httpx.Client(base_url=base_url, timeout=60, cookies=cookies[role]) as client:
            # Users arrive spread over the first think period instead of all at once.
            time.sleep(pause.uniform(0, think))
            n = 0
            while time.perf_counter() < stop_at:
                path = paths[role][n % len(paths[role])]
                started = time.perf_counter()
                try:
                    failed = client.get(path).status_code != 200
                except httpx.HTTPError:
                    failed = True
                result.add(time.perf_counter() - started, failed)
                n += 1
                if think:
                    time.sleep(pause.uniform(0.5 * think, 1.5 * think))

    with ThreadPoolExecutor(max_workers=users) as pool:
        list(pool.map(user, range(users)))
    return result


# ---------------------------------------------------------------- main


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--base-url", default="http://127.0.0.1:8000/api")
    parser.add_argument("--users", type=int, default=100)
    parser.add_argument("--seconds", type=float, default=30)
    parser.add_argument(
        "--think",
        type=float,
        default=2.0,
        help="average seconds a user reads a page before the next click (0 = stress test)",
    )
    args = parser.parse_args()
    base = args.base_url.rstrip("/")
    report: list[tuple[str, str, float | None, bool]] = []

    def record(nfr: str, what: str, seconds: float | None, passed: bool | None = None) -> None:
        target = TARGETS.get(nfr)
        good = passed if passed is not None else (seconds is not None and seconds < (target or 0))
        report.append((nfr, what, seconds, good))
        shown = f"{seconds:7.2f} s" if seconds is not None else " " * 9
        print(f"[{'PASS' if good else 'FAIL'}] {nfr}  {shown}  {what}", flush=True)

    admin, head, teacher, public = (Session(base) for _ in range(4))
    if not ok(admin.get("/auth/setup")).json()["needs_setup"]:
        print(
            "Refusing to run: this server already has accounts. Use a fresh, empty "
            "database made for benchmarking.",
            file=sys.stderr,
        )
        return 2

    admin_password, head_password, teacher_password = (strong_password() for _ in range(3))
    ok(
        admin.send(
            "POST",
            "/auth/setup",
            json={
                "name": "Benchmark Admin",
                "email": "admin@benchmark.edu",
                "password": admin_password,
            },
        ),
        201,
    )
    department_id = ok(
        admin.send("POST", "/departments", json={"department_name": DEPARTMENT}), 201
    ).json()["department_id"]
    ok(
        admin.send(
            "POST",
            "/users",
            json={
                "name": "Benchmark Head",
                "email": "head@benchmark.edu",
                "role": "DEPARTMENT_HEAD",
                "department_id": department_id,
                "password": head_password,
            },
        ),
        201,
    )

    # NFR-05: one workbook with 5,680 records, validated and then saved.
    data = workbook()
    upload, t_upload = timed(
        lambda: admin.send("POST", "/import/excel", files={"file": ("benchmark.xlsx", data, XLSX)})
    )
    summary = ok(upload).json()
    _, t_confirm = timed(
        lambda: ok(admin.send("POST", f"/import/excel/{summary['import_id']}/confirm"))
    )
    record(
        "NFR-05",
        f"Excel import of {summary['total_rows']:,} records: validate "
        f"{t_upload:.2f} s + save {t_confirm:.2f} s",
        t_upload + t_confirm,
    )

    teachers = ok(
        admin.get("/users", params={"role": "TEACHER", "search": "t0@benchmark.edu"})
    ).json()
    ok(
        admin.send(
            "POST",
            f"/users/{teachers['items'][0]['user_id']}/password",
            json={"password": teacher_password},
        ),
        204,
    )
    ok(
        head.send(
            "POST", "/auth/login", json={"email": "head@benchmark.edu", "password": head_password}
        )
    )
    ok(
        teacher.send(
            "POST", "/auth/login", json={"email": "t0@benchmark.edu", "password": teacher_password}
        )
    )

    # NFR-02: class timetable for 500 students, 50 teachers, 30 rooms, 100 courses.
    settings = {
        "timetable_type": "CLASS",
        "department_id": department_id,
        "semester": 6,
        "start_date": "2026-09-01",
        "end_date": "2027-01-15",
    }
    generated, t_generate = timed(lambda: head.send("POST", "/timetables/generate", json=settings))
    result = ok(generated, 201).json()
    timetable_id = result["timetable"]["timetable_id"]
    entries = result["entries"]
    record(
        "NFR-02",
        f"generate: {len(entries)} classes, {len(result['conflicts']['conflicts'])} conflicts",
        t_generate,
    )

    # NFR-03 / NFR-07: one refused edit and one saved edit, each validated by the server.
    first, second = entries[0], entries[1]
    refused, t_refused = timed(
        lambda: head.send(
            "PATCH",
            f"/timetable-entries/{second['entry_id']}",
            json={
                "date": first["date"],
                "start_time": first["start_time"],
                "end_time": first["end_time"],
                "room_id": first["room_id"],
            },
        )
    )
    record(
        "NFR-03",
        f"conflicting edit refused (HTTP {refused.status_code})",
        t_refused,
        refused.status_code == 409 and t_refused < TARGETS["NFR-03"],
    )
    saved_time = None
    day0 = date.fromisoformat(second["date"])
    for offset in range(6):
        day = day0 + timedelta(days=offset)
        for start, end in (("15:00", "16:30"), ("16:30", "18:00"), ("12:00", "13:30")):
            if day.weekday() == 6 or (day.isoformat(), start) == (
                second["date"],
                second["start_time"],
            ):
                continue
            response, seconds = timed(
                lambda d=day, s=start, e=end: head.send(
                    "PATCH",
                    f"/timetable-entries/{second['entry_id']}",
                    json={"date": d.isoformat(), "start_time": s, "end_time": e},
                )
            )
            if response.status_code == 200:
                saved_time = seconds
                break
        if saved_time is not None:
            break
    record("NFR-03", "valid edit validated and saved", saved_time)

    ok(head.send("POST", f"/timetables/{timetable_id}/submit"))
    ok(head.send("POST", f"/timetables/{timetable_id}/approve"))
    ok(head.send("POST", f"/timetables/{timetable_id}/publish"))

    # NFR-06: downloads.
    for fmt in ("xlsx", "pdf"):
        response, seconds = timed(
            lambda f=fmt: head.get(f"/timetables/{timetable_id}/export", params={"format": f})
        )
        ok(response)
        record(
            "NFR-06",
            f"{fmt.upper()} export of {len(entries)} entries ({len(response.content):,} bytes)",
            seconds,
        )

    # NFR-01: common requests one after another, five times each.
    public_query = {"department_id": department_id, "semester": 6, "timetable_type": "CLASS"}
    reads: list[tuple[Session, str, dict[str, object]]] = [
        (admin, "/students", {"page_size": 20}),
        (admin, "/teachers", {"page_size": 20}),
        (admin, "/users", {"page_size": 20}),
        (admin, "/import/history", {}),
        (head, "/timetables", {}),
        (head, f"/timetables/{timetable_id}", {}),
        (head, "/correction-requests", {}),
        (head, "/change-history", {"page_size": 20}),
        (teacher, "/timetables", {"status": "PUBLISHED", "timetable_type": "CLASS"}),
        (teacher, "/timetables/mine", {}),
        (public, "/public/timetables", public_query),
    ]
    durations = []
    for session, path, params in reads:
        for _ in range(5):
            response, seconds = timed(lambda s=session, p=path, q=params: s.get(p, params=q))
            ok(response)
            durations.append(seconds)
    record(
        "NFR-01",
        f"{len(durations)} common reads: median {statistics.median(durations):.3f} s, "
        f"p95 {percentile(durations, 0.95):.3f} s, slowest",
        max(durations),
    )

    # NFR-04: concurrent users. The public viewer is limited to 60 requests per minute per IP,
    # so from one machine only staff sessions take part; students are covered by NFR-01.
    staff_paths = [
        [
            f"/timetables/{timetable_id}",
            "/timetables",
            "/correction-requests",
            "/change-history?page_size=20",
        ],
        [
            "/timetables?status=PUBLISHED&timetable_type=CLASS",
            "/timetables/mine",
            f"/timetables/{timetable_id}",
        ],
        [
            "/students?page_size=20",
            "/teachers?page_size=20",
            "/courses?page_size=20",
            "/rooms?page_size=20",
        ],
    ]
    load = load_test(
        base,
        [head.http.cookies, teacher.http.cookies, admin.http.cookies],
        staff_paths,
        args.users,
        args.seconds,
        args.think,
    )
    total = len(load.durations)
    p95 = percentile(load.durations, 0.95)
    record(
        "NFR-04",
        f"{args.users} concurrent users (think {args.think:g} s) for {args.seconds:.0f} s: "
        f"{total:,} requests "
        f"({total / args.seconds:.0f}/s), {load.errors} errors, median "
        f"{statistics.median(load.durations):.3f} s, p95",
        p95,
        load.errors == 0 and p95 < TARGETS["NFR-01"],
    )

    failed = [nfr for nfr, _, _, good in report if not good]
    print(f"\n{len(report) - len(failed)}/{len(report)} measurements within target")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
