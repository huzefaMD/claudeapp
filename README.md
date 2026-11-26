# HuzefAI: Student Training Management Platform

A platform for running IT training (cloud, DevOps, AI): structured courses, hands-on
projects with a trainer-review workflow, assignments, announcements, and verifiable certificates.

**Stack:** Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS 4,
Prisma 6, PostgreSQL, Auth.js v5 (credentials), Zod.

## Roles

| Role | Can do |
| --- | --- |
| **Student** | Work through enrolled courses and lessons, submit projects (repo/demo links + files, resubmit after feedback), submit assignments, read announcements, earn and share certificates. |
| **Trainer** | See only their assigned batches: per-student progress, review project submissions (approve / request changes), grade assignments, post batch announcements, export their batch's progress as CSV. |
| **Admin** | Manage users (create, suspend, role, reset password), build courses (modules, lessons, projects, assignments), create batches, assign trainers, enroll students, post announcements, revoke/reinstate certificates, and view progress reports (per course and per batch) with CSV export. Every admin action is audit-logged. |

Courses are created in the admin UI, never in code. There is no self-signup: accounts are created by an admin.

### Project workflow

```
NOT_STARTED → IN_PROGRESS → SUBMITTED → UNDER_REVIEW → APPROVED
                    ▲            │             │
                    └── CHANGES_REQUESTED ◄────┘   (student resubmits → new version)
```

Transitions live in `src/lib/workflow.ts` and are applied with guarded updates, so concurrent
reviewers or double clicks can't both decide a submission.

### Reports

`/admin/reports` summarises each course and batch (enrolled, certified, average lesson progress,
projects approved, average assignment score) and exports student-level progress as CSV (all, or
filtered by course or batch). Trainers can export their own batches only. Exports neutralise
spreadsheet formulas (`= + - @`) in text cells, since students choose their own names. Dropped
enrollments are left out of the summaries but kept in the CSV; revoked certificates don't count as certified.

### Certificates

Issued automatically once a student has completed **every lesson** and has **every project
approved**. Each has an unguessable code (`HZ-XXXX-XXXX-XXXX`) and a public page at `/verify/<code>`
(print to PDF from the browser). Revoked certificates stay on record and show as revoked.

## Local development

Requires Node 22+ and PostgreSQL 16.

```bash
npm install
cp .env.example .env            # set DATABASE_URL and AUTH_SECRET (openssl rand -base64 32)
npx prisma migrate dev          # create/upgrade the schema
npm run db:seed                 # DEV ONLY: demo users + a sample course
npm run dev                     # http://localhost:3000
```

Seeded demo accounts (password `Password123!`): `admin@`, `trainer@`, `student@huzefai.dev`,
plus `trainer2@` / `student2@` (not assigned to anything; used by the access-control tests).
**Never run the seed in production.**

## Production (Docker)

```bash
cp .env.example .env            # set POSTGRES_PASSWORD and AUTH_SECRET
docker compose up -d --build    # db → migrations → app on :3000
ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" ADMIN_PASSWORD='min 10 characters' \
  docker compose run --rm tools npx tsx scripts/create-admin.ts
```

- Put the app behind a TLS-terminating reverse proxy (`AUTH_TRUST_HOST=true` is already set).
- Uploaded files live in the `uploads` volume (`STORAGE_DIR`, default `/data/storage`). Back up
  both volumes (`pgdata`, `uploads`).
- Upgrade: `git pull && docker compose up -d --build` (migrations run automatically).
- Without Docker: `npm run build`, `npm run db:deploy`, then run `.next/standalone/server.js`
  after copying `public/` and `.next/static/` next to it.

## Testing

```bash
npm run test:unit    # workflow state machine
npm run lint
npm run build && npm run start -- -p 3100   # in one terminal… (prints a harmless "standalone" warning)
npm run e2e          # …browser suites (needs a freshly seeded dev DB)
npm run a11y         # axe-core audit of every main screen, all roles
```

The e2e suites use [Playwright](https://playwright.dev) (install it and Chromium separately:
`npm i -D playwright && npx playwright install chromium`) and `psql`. They read `E2E_BASE_URL`
and `E2E_DATABASE_URL` and clean up the data they create.

## Project layout

```
prisma/              schema, migrations, dev seed
scripts/             create-admin.ts (production bootstrap)
src/auth*.ts         Auth.js config (edge-safe config split from the DB-backed one)
src/proxy.ts         optimistic role-based redirects (cookie-only)
src/lib/guards.ts    server-side role + active-status checks (the real enforcement)
src/lib/             workflow, certificates, storage, trainer/student queries
src/app/(student)    student area      src/app/(trainer)  trainer area
src/app/(admin)      admin area        src/app/verify     public certificate check
e2e/                 browser + unit tests
```

## Security model

- Server components/actions re-check the user's role **and active status** in the database on
  every request; the proxy is only an optimistic first filter.
- Trainers reach student data only through `BatchTrainer → Batch → Enrollment`.
- Uploads: extension allow-list, size/count limits, server-derived content types, random storage
  keys, downloads only via access-checked routes as attachments with `nosniff`.
- Suspended users are signed out of live sessions and blocked from file downloads.

## Known gaps

Not yet built: login rate limiting and security headers, self-service password reset/change,
email delivery (notifications are in-app only), cloud file storage (S3/R2/Blob, behind the
`FileStorage` interface in `src/lib/storage.ts`), server-generated certificate PDFs, and charts/time-series in reports (tables and CSV only).
