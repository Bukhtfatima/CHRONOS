# CHRONOS – Frontend

React frontend for **CHRONOS**, the Smart Examination and Class Timetable Management System
(see `../docs/CHRONOS_SRS.pdf`). Screens follow `../docs/CHRONOS_Frontend_Designs.pdf`.

**Stack:** Vite · React 18 · TypeScript (strict) · React Router 6 · TanStack Query 5 ·
React Hook Form + Zod · MSW (mock API) · Vitest + React Testing Library · ESLint + Prettier.

## 1. Install

Requirements: **Node.js 22.12 or newer** (tested with Node 24) and npm.

```bash
cd frontend
npm install
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```

`.env` contains only one setting:

```bash
VITE_API_BASE_URL=http://localhost:8000   # where the FastAPI backend runs
```

Never put secrets in `.env`. Everything in a `VITE_` variable is visible in the browser.

## 2. Run with the mock API (no backend needed)

```bash
npm run dev
```

Open http://localhost:5173. In this mode **Mock Service Worker** answers every API call with
realistic data from the designs. The mocks also enforce the same roles and business rules
(BR-11 to BR-14) as the real backend. Mock data lives in memory and resets when you reload.

| Role                                | Email                      | Password      |
| ----------------------------------- | -------------------------- | ------------- |
| Department Head (Dr. Farhan Shaikh) | `hod.cs@usindh.edu.pk`     | `Chronos2026` |
| Administrator (Admin Office)        | `admin@usindh.edu.pk`      | `Chronos2026` |
| Teacher (Dr. Rabia Abro)            | `rabia.abro@usindh.edu.pk` | `Chronos2026` |

Students have no accounts: open http://localhost:5173/timetables (no login).

The mocks are **never** included in a production build.

## 3. Run against the FastAPI backend

1. Start the backend, e.g. on `http://localhost:8000`.
2. Set `VITE_API_BASE_URL` in `.env` to the backend URL.
3. Start the dev server **without mocks**:

   ```bash
   npm run dev:backend
   ```

### What the backend must provide

- **Session cookie.** `POST /auth/login` sets the session as an **httpOnly, Secure,
  SameSite=Strict** cookie. The frontend never reads or stores tokens.
- **CSRF token.** The backend also sets a readable (non-httpOnly) cookie named `csrf_token`.
  The frontend sends its value in an `X-CSRF-Token` header on every POST, PUT, PATCH and DELETE.
- **CORS.** The frontend (`:5173`) and the API (`:8000`) are different origins, so the backend
  must allow the frontend origin, with credentials (`Access-Control-Allow-Credentials: true`)
  and the `X-CSRF-Token` and `Content-Type` headers. Browsers send preflight requests for
  uploads and other writes.
- **401 on an expired session.** Any 401 from a protected endpoint signs the user out.
  The frontend also signs users out after 15 minutes of inactivity (NFR-13).
- **Error bodies** are never shown to users. The frontend shows generic messages, so do not
  rely on error text reaching the screen.
- **Excel upload.** `POST /import/excel` receives `multipart/form-data` with a `file` field.
  The frontend accepts only `.xlsx` files up to 10 MB, but the backend must check again
  (NFR-18).

### API endpoints used

All calls go through `src/api/` (`client.ts` is the only place that does HTTP).

| Area                 | Endpoints                                                                                                                                                                                                                                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth                 | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` (for teachers, also returns `teacher_id`)                                                                                                                                                                                                                           |
| Academic data        | `GET/POST /students`, `GET/PATCH/DELETE /students/{id}`; the same for `/teachers`, `/courses`, `/departments`, `/rooms`, `/enrollments`, `/availability`. Lists accept `page`, `page_size`, `search`, `department_id` and return `{ items, total, page, page_size }`                                                        |
| Availability         | `PUT /availability` (replaces all periods of one teacher)                                                                                                                                                                                                                                                                   |
| Excel import         | `POST /import/excel`, `POST /import/excel/{id}/confirm`, `GET /import/template`, `GET /import/history`                                                                                                                                                                                                                      |
| Timetables           | `GET /timetables`, `GET /timetables/{id}`, `POST /timetables/generate`, `POST /timetables/{id}/validate`, `POST /timetables/{id}/submit`, `POST /timetables/{id}/approve`, `POST /timetables/{id}/reject`, `POST /timetables/{id}/publish`, `GET /timetables/{id}/export?format=xlsx\|pdf`, `PATCH /timetable-entries/{id}` |
| Requests and history | `GET/POST /correction-requests`, `POST /correction-requests/{id}/decision`, `GET /change-history`                                                                                                                                                                                                                           |
| Public (no login)    | `GET /public/timetables` (index or one timetable with `department_id`, `semester`, `timetable_type`), `GET /public/timetables/{id}/export?format=pdf`                                                                                                                                                                       |

The following endpoints are **not listed in SRS Part 9**. The screens need them, so they are
proposed here: `/auth/me`, `/enrollments`, `POST /timetables/{id}/submit`,
`POST /import/excel/{id}/confirm`, `PUT /availability`, and the index form of
`GET /public/timetables`. `POST /timetables/generate` also takes an optional `exam_duration_minutes` (90, 120 or 180) for examination timetables (FR-25). Request and response shapes are the types in `src/types/`.

## 4. Tests, lint and build

```bash
npm run test          # all tests once (Vitest + React Testing Library + MSW)
npm run test:watch    # watch mode
npm run lint          # ESLint, zero warnings allowed
npm run format        # Prettier
npm run typecheck     # TypeScript only
npm run build         # type check + production build into dist/
npm run preview       # serve the production build locally
npm audit             # must show no high or critical issues
```

On Windows, `npm run test` uses `scripts/run-vitest.mjs`. VS Code can open the folder as
`d:\…` (lower-case drive letter), which makes Vitest load itself twice and fail with
"Vitest failed to find the runner". The script fixes the drive-letter case first.
`vite.config.ts` resolves its root and the `@` alias to the true-case path for the same reason
(otherwise `npm run build` from such a shell bundles React twice). The build also fails if
any module is bundled twice under different path casing.

### Production build

- **HTTPS only (NFR-20).** `npm run build` stops when `VITE_API_BASE_URL` is not `https://…`.
  Copy `.env.production.example` to `.env.production` and set the HTTPS API URL, or leave it
  empty when the API is served from the same origin. `.env.production` overrides `.env` for
  builds, so the `http://localhost:8000` development value never reaches `dist/`.
- **No mock tooling in `dist/`.** MSW needs `public/mockServiceWorker.js` for `npm run dev`;
  the build removes that file from the output, and no production chunk imports MSW.

## 5. Project structure

```text
src/
  api/          HTTP client (cookies, CSRF, timeout, 401) and typed endpoint functions
  components/   Shared UI: Sidebar, Card, StatCard, TimetableGrid, DataTable, Modal, Toast, …
  hooks/        TanStack Query hooks, useAuth, inactivity timer, debounce
  mocks/        MSW mock API and data (development and tests only)
  pages/        One folder per page (lazy-loaded)
  routes/       Routes, ProtectedRoute (role checks), paths
  styles/       Design tokens (CSS variables from docs/chronos.html) and base styles
  test/         Test setup and helpers
  types/        One type per SRS database table
  utils/        Formatting, validation (Zod) and other helpers
```

## 6. Security notes

- The frontend only **hides** pages by role. **The backend must authorize every request.**
- No tokens or passwords are kept in `localStorage`, `sessionStorage` or persistent state.
  ESLint blocks web storage, `dangerouslySetInnerHTML` and `console.log`.
- All forms are validated with Zod for a better user experience; the backend validates again.
- Open tabs share one session cookie, so they share session state through a
  `BroadcastChannel` (`chronos-session`; plain notices, no tokens or user data). Activity in
  any tab counts for the 15-minute limit, and signing out in one tab clears every tab.
- Download file names are sanitized (`safeFileName` in `src/utils/file.ts`).

## 7. Accessibility deviations from the design

`docs/chronos.html` is followed closely, with these small changes to meet WCAG AA:

- Keyboard focus on buttons, cards and links is a solid brand ring (`--ring-focus`); text
  fields keep the design's soft halo plus the brand border. A focused field with an error has
  its own darker red ring.
- Timetable slots show the teacher and room lines at full ink (the design fades them to 85% /
  80%), and "Free" slots use `--muted` instead of the placeholder grey.
- Page subtitles and the ghost button use `--text-secondary` instead of `--muted`.
