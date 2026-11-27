# HuzefAI: Student Training Management Platform

A platform for running IT training (cloud, DevOps, AI): structured courses, hands-on
projects with a trainer-review workflow, assignments, announcements, and verifiable certificates.

**Stack:** Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS 4,
Prisma 6, PostgreSQL, Auth.js v5 (credentials), Zod.

## Roles

| Role | Can do |
| --- | --- |
| **Everyone** | Reset a forgotten password by email, change their password, and choose whether to receive notification emails (Account page). |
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
  docker compose run --rm tools node scripts/create-admin.mjs
```

- Put the app behind a TLS-terminating reverse proxy (`AUTH_TRUST_HOST=true` is already set).
- Uploaded files live in the `uploads` volume by default (see [File storage](#file-storage)). Back up
  the `pgdata` volume, and `uploads` too unless you use S3-compatible storage.
- Upgrade: `git pull && docker compose up -d --build` (migrations run automatically).
- The image runs as a non-root user, restarts automatically, and has a health check on `/login`
  (`docker compose ps` shows `healthy`). It contains the built server and the Prisma migration CLI
  (about 740 MB), but no source, tests or docs.
- Without Docker: `npm run build`, `npm run db:deploy`, then run `.next/standalone/server.js`
  after copying `public/` and `.next/static/` next to it. Note that `next build` copies a local
  `.env` into `.next/standalone/`; don't ship that folder to a server you don't control.

## Email

Email is used for **password reset** (`/forgot-password`) and for **notification copies**: a trainer is
emailed when work is submitted; a student when a project is reviewed, an assignment is graded, an
announcement is posted, or a certificate is earned. Everyone can opt out on their Account page
(in-app notifications always remain). A failed email is logged and never breaks the action that
triggered it.

`MAIL_DRIVER=console` (the default) only logs messages, so development can't email real people.
In production, with `console`, message bodies are not logged at all (they can contain reset links).

### Sending with Gmail

1. Use a Google account with **2-Step Verification** on, then create an **App Password**
   (Google Account → Security → 2-Step Verification → App passwords). It's a 16-character code.
   Your normal password will not work, and shouldn't be used here.
2. Set in `.env` (or your hosting environment):

   ```bash
   APP_URL=https://learn.yourdomain.com     # used in email links; required
   MAIL_DRIVER=smtp
   SMTP_USER=you@gmail.com
   SMTP_PASSWORD=abcdefghijklmnop            # the App Password
   MAIL_FROM="HuzefAI <you@gmail.com>"       # Gmail sends from the authenticated account anyway
   # SMTP_HOST=smtp.gmail.com, SMTP_PORT=465 are the defaults
   ```
3. Restart, open `/forgot-password`, and request a reset for your own account to test it.

**Limits:** a free Gmail account may send about 500 recipients/day (about 2,000 on Google Workspace).
A batch announcement counts one per student, and Gmail rejects mail over the limit (logged as
`[mail] failed to email …`). For larger cohorts, point the same `SMTP_*` variables at a transactional
provider (Amazon SES, Resend, Postmark, SendGrid) with no code changes.

### Password reset and sessions

Reset links are single-use, expire after 1 hour, and only the newest link works. Only a SHA-256 of
each token is stored. The forgot-password form gives the same answer whether or not an account
exists, and sends at most one email per account per minute. Changing or resetting a password (or an
admin resetting it) ends every existing session of that user.

## Production checklist

Set these in `.env` (copy `.env.example`; with Docker Compose that file feeds the stack). Never commit it.

| Variable | Set to |
| --- | --- |
| `AUTH_SECRET` | a fresh random value: `openssl rand -base64 32` |
| `POSTGRES_PASSWORD` | a fresh strong password (Docker Compose). Otherwise put the password in `DATABASE_URL` |
| `APP_URL` | your real public address, e.g. `https://learn.example.com`. Used in email links |
| `TRUST_PROXY` | **leave unset** unless a reverse proxy you control sits in front (see Security model) |
| `MAIL_DRIVER`, `SMTP_*`, `MAIL_FROM` | see [Email](#email). Without them, password reset emails are not sent |
| `STORAGE_DRIVER` + `S3_*` | optional; local disk by default (see [File storage](#file-storage)) |

Then: start the stack, create the first admin (`docker compose run --rm tools node scripts/create-admin.mjs`
with `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD`), and **never run `db:seed` in production** (it creates
demo accounts with a published password).

**HTTPS is required for real use.** Without it, passwords cross the network in clear text and the
session cookie isn't marked `Secure`. The app listens on plain HTTP (port 3000), so you need something
in front that provides TLS. You do **not** need to run your own reverse proxy:

- **A hosting platform** that gives you HTTPS automatically (Render, Railway, Fly.io, ...): point it at
  the Docker image. Nothing else to configure; the app detects HTTPS from the platform's
  `X-Forwarded-Proto` header. Leave `TRUST_PROXY` unset unless the platform documents that it
  overwrites client-supplied `X-Forwarded-For`.
- **A VPS**: put a TLS terminator in front, such as [Caddy](https://caddyserver.com) (automatic
  Let's Encrypt certificates) or a cloud load balancer.

The app also works over plain HTTP (for a trusted internal network or a quick trial): the strict
CSP and all other protections stay on, and the browser is just not told to upgrade requests to HTTPS.

## Deploying to a hosting platform

Any platform that runs a Docker image and provides HTTPS and a managed PostgreSQL works (Render,
Railway, Fly.io, ...). The image sets itself up from environment variables, so no shell is needed:

1. Create a PostgreSQL database on the platform and copy its connection string.
2. Create a web service **from this repository's `Dockerfile`** (build the default/last stage).
3. Set these environment variables:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | the platform's connection string. If it requires SSL, add `?sslmode=require` |
   | `AUTH_SECRET` | a fresh value: `openssl rand -base64 32` |
   | `APP_URL` | the service's public `https://` address (used in email links) |
   | `RUN_MIGRATIONS` | `true`: the container applies pending migrations on every start and refuses to start if one fails |
   | `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` | your first admin. Created on boot **only if no admin exists**; **delete `ADMIN_PASSWORD` after you've signed in** |
   | `STORAGE_DRIVER`, `S3_*` | **required**, see below |
   | `MAIL_DRIVER`, `SMTP_*`, `MAIL_FROM` | optional, see [Email](#email) |

   Do not set `PORT` (the platform does; the image follows it) and leave `TRUST_PROXY` unset.
4. Set the platform's health check path to `/login` (or rely on the image's built-in `HEALTHCHECK`).
5. Deploy, open the URL, sign in as your admin, and create courses, batches and users from the admin area.

**Uploads need persistent storage.** Platform filesystems are normally wiped on every deploy, so with
the default local-disk driver students' uploaded files would silently disappear. Either set
`STORAGE_DRIVER=s3` with an S3-compatible bucket (AWS S3, Cloudflare R2, ...; see [File storage](#file-storage)),
or attach a persistent disk/volume to the service and mount it at `/data/storage` (one instance only).

Notes:
- **Several instances are fine** when you use S3 storage: sessions are stateless, rate limits live
  in the database, and migrations take a database lock, so instances starting together migrate once.
- If your platform has a separate "pre-deploy"/"release" command, `RUN_MIGRATIONS=true` is simpler;
  you can instead run `node node_modules/prisma/build/index.js migrate deploy` there.
- Gmail email uses SMTP on ports 465/587: check that your platform's plan allows outbound SMTP
  (some free tiers block it). If it does, use a provider with an SMTP relay on an allowed port.
- Never run `db:seed` on a platform database (demo accounts with a published password).

## File storage

Uploads (project files, assignment files) go through one interface, `FileStorage` in
`src/lib/storage.ts`, chosen with `STORAGE_DRIVER`:

| Driver | Use for | Config |
| --- | --- | --- |
| `local` (default) | development, single-server deployments | `STORAGE_DIR` |
| `s3` | production: AWS S3, **Cloudflare R2**, MinIO, any S3-compatible service | `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT` (R2/MinIO), `S3_ACCESS_KEY_ID` + `S3_SECRET_ACCESS_KEY` (or an IAM role), `S3_FORCE_PATH_STYLE` |

Keep the bucket **private**: files are only ever served through the app's access-checked
download routes. Objects are stored under an `uploads/` prefix as opaque `application/octet-stream`.

**Moving existing local files to S3** (storage keys are identical across drivers, so the database
needs no changes; the script is safe to re-run):

```bash
STORAGE_DRIVER=s3 S3_BUCKET=... S3_REGION=... npm run storage:migrate -- --dry-run   # preview
STORAGE_DRIVER=s3 S3_BUCKET=... S3_REGION=... npm run storage:migrate                # copy
# then set STORAGE_DRIVER=s3 for the app and restart
```

With Docker, run it as `docker compose run --rm tools npm run storage:migrate` (the `tools`
service mounts the `uploads` volume). It reports any file referenced in the database but missing
on disk, and exits non-zero in that case.

## Testing

```bash
npm run test:unit    # workflow state machine
npm run lint
npm run build && npm run start -- -p 3100   # in one terminal… (prints a harmless "standalone" warning)
npm run e2e          # …browser suites (needs a freshly seeded dev DB; the email and hardening suites start their own app, so run `npm run build` first)
npm run a11y         # axe-core audit of every main screen, all roles
```

The e2e suites use [Playwright](https://playwright.dev) (install it and Chromium separately:
`npm i -D playwright && npx playwright install chromium`) and `psql`. They read `E2E_BASE_URL`
and `E2E_DATABASE_URL` and clean up the data they create.

`npm run test:unit` also checks the S3 driver when `TEST_S3_ENDPOINT` points at an S3-compatible
server (e.g. `moto_server -p 5055` or MinIO); to run the upload suites against S3, start the app with
`STORAGE_DRIVER=s3` and the `S3_*` variables.

## Project layout

```
prisma/              schema, migrations, dev seed
scripts/             create-admin.mjs (first admin), migrate-storage.ts
docker-entrypoint.sh optional migrate-on-start + first-admin bootstrap for single-container deploys
src/auth*.ts         Auth.js config (edge-safe config split from the DB-backed one)
src/proxy.ts         optimistic role-based redirects (cookie-only)
src/lib/guards.ts    server-side role + active-status checks (the real enforcement)
src/lib/             workflow, certificates, storage, trainer/student queries
src/app/(student)    student area      src/app/(trainer)  trainer area
src/app/(admin)      admin area        src/app/verify     public certificate check
e2e/                 browser + unit tests (incl. email suite with a local SMTP sink)
```

## Security model

**Access control**
- Server components/actions re-check the user's role **and active status** in the database on
  every request; the proxy is only an optimistic first filter.
- Trainers reach student data only through `BatchTrainer → Batch → Enrollment`.
- Suspended users are signed out of live sessions and blocked from file downloads; a password change
  ends all of a user's sessions (each JWT carries a password version that guards compare with the database).
- Uploads: extension allow-list, size/count limits, server-derived content types, random storage
  keys, downloads only via access-checked routes as attachments with `nosniff` and a sandboxed CSP.

**Browser hardening** (`src/lib/security-headers.ts`, `src/proxy.ts`, `next.config.ts`)
- A per-request **nonce-based Content-Security-Policy**: scripts run only with the request's nonce
  (no `unsafe-inline`/`unsafe-eval` in production), no plugins, no framing (`frame-ancestors 'none'`),
  `form-action`/`base-uri` locked to the site, `upgrade-insecure-requests`. Embedded lesson videos
  need `https:`.
- Every response: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`,
  `Cross-Origin-Opener/Resource-Policy`; HSTS in production; no `X-Powered-By`.
- To carry a nonce, every page renders per request (the root layout opts out of static prerendering).
  This app is authenticated and dynamic anyway. If you embed other third-party scripts or frames,
  extend the policy in `buildCsp`.

**Brute-force and abuse limits** (`src/lib/rate-limit.ts`; counters live in PostgreSQL, so they hold
across instances and restarts)

| Protection | Limit | Notes |
| --- | --- | --- |
| Login failures per account | 8 / 15 min | Enforced inside Auth.js `authorize()`, so it also covers direct POSTs to `/api/auth/callback/credentials`. Only failures count; success clears the counter; a password reset lifts a lockout. |
| Login failures per IP | 30 / 15 min | Needs `TRUST_PROXY=true`. |
| Password-reset requests per IP | 10 / hour | Plus one email per account per minute. Same response either way. |
| Wrong current password on Account page | 5 / 15 min per user | |
| Public certificate lookups per IP | 60 / min | HTTP 429 with `Retry-After`. Needs `TRUST_PROXY=true`. |

Unknown and known accounts get identical login responses (a dummy bcrypt comparison equalises timing).

**`TRUST_PROXY`:** set `TRUST_PROXY=true` only when a reverse proxy/load balancer you control sets
`X-Forwarded-For` (and strips client-supplied values). Otherwise the header is attacker-controlled,
so per-IP limits are skipped rather than spoofable. Per-account limits always apply. A determined
attacker could still lock a known account for 15 minutes by failing logins on purpose; the owner can
lift it by resetting their password by email.

## Known gaps

Not yet built: two-factor authentication, an admin "email an invite" option for new users, a Vercel Blob storage driver (S3 and R2 are
supported), server-generated certificate PDFs, and charts/time-series in reports (tables and CSV only).
