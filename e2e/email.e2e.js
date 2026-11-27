// Email end-to-end suite. Self-contained: starts a local SMTP sink and its own app instance
// (needs a prior `npm run build`) configured to send through it. Needs `psql`, `playwright`,
// and a freshly seeded dev database (E2E_DATABASE_URL).
const DB = process.env.E2E_DATABASE_URL ?? "postgresql://huzefai:huzefai_dev@localhost:5432/huzefai";
const { chromium } = require("playwright");
const { execFileSync, spawn } = require("child_process");
const fs = require("fs");
const { SMTPServer } = require("smtp-server");
const { simpleParser } = require("mailparser");

const PORT = 3102, SMTP_PORT = 2525, B = `http://localhost:${PORT}`;
// execFileSync (no shell): bcrypt hashes contain $2b$10$..., which a shell would expand and corrupt.
const sql = (q) => execFileSync("psql", ["-At", DB, "-c", q]).toString().trim();
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vis = async (loc, t = 8000) => { try { await loc.first().waitFor({ timeout: t }); return true; } catch { return false; } };

// ---------- SMTP sink ----------
const inbox = [];
let sink;
const startSink = () => new Promise((resolve) => {
  sink = new SMTPServer({
    authOptional: false, allowInsecureAuth: true, disabledCommands: ["STARTTLS"],
    onAuth: (a, _s, cb) => (a.username === "test" && a.password === "test" ? cb(null, { user: 1 }) : cb(new Error("bad credentials"))),
    onData: (stream, _s, cb) => { simpleParser(stream).then((m) => { inbox.push({ to: m.to.value.map((x) => x.address), from: m.from.text, subject: m.subject, text: m.text, html: m.html, at: Date.now() }); cb(); }, cb); },
  });
  sink.listen(SMTP_PORT, "127.0.0.1", resolve);
});
const waitMail = async (pred, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { const m = inbox.find(pred); if (m) return m; await sleep(150); } return null; };
const toUser = (email) => (m) => m.to.includes(email);
const none = async (pred, ms = 2000) => { await sleep(ms); return !inbox.some(pred); };

// ---------- app under test ----------
let app, br;
const startApp = async () => {
  app = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], {
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, MAIL_DRIVER: "smtp", SMTP_HOST: "127.0.0.1", SMTP_PORT: String(SMTP_PORT), SMTP_SECURE: "false", SMTP_USER: "test", SMTP_PASSWORD: "test", MAIL_FROM: "HuzefAI <noreply@huzefai.test>", APP_URL: B },
  });
  app.log = ""; app.stdout.on("data", (d) => (app.log += d)); app.stderr.on("data", (d) => (app.log += d));
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + "/login")).ok) return; } catch {} await sleep(500); }
  throw new Error("app did not start:\n" + app.log);
};

async function login(email, password = "Password123!", home) {
  const ctx = await br.newContext(); const page = await ctx.newPage();
  await page.goto(B + "/login");
  await page.fill("input[name=email]", email); await page.fill("input[name=password]", password);
  await page.click("form button");
  if (home) { await page.waitForURL(B + home, { waitUntil: "commit" }); await page.locator("header").waitFor(); }
  return { ctx, page };
}

// original credentials, restored at the end
const snap = {};
for (const e of ["student@huzefai.dev", "trainer2@huzefai.dev"]) snap[e] = sql(`select "passwordHash" from "User" where email='${e}'`);
const cleanup = () => {
  for (const [e, h] of Object.entries(snap)) sql(`update "User" set "passwordHash"='${h}', "passwordChangedAt"=null, "emailNotifications"=true, status='ACTIVE' where email='${e}'`);
  sql(`delete from "PasswordResetToken"; delete from "Certificate"; delete from "Announcement"; delete from "Notification"; delete from "StudentProject"; delete from "LessonProgress"; delete from "AssignmentSubmission"; delete from "AuditLog"; update "Enrollment" set status='ACTIVE' where status='COMPLETED'`);
};
const tokenFrom = (mail) => (mail.text.match(/\/reset-password\/([A-Za-z0-9_-]+)/) ?? [])[1];

(async () => {
  cleanup();
  fs.mkdirSync("storage", { recursive: true });
  await startSink(); await startApp();
  br = await chromium.launch();
  const STUDENT = "student@huzefai.dev", TRAINER = "trainer@huzefai.dev";

  // =============== A. forgot / reset password ===============
  let p = await (await br.newContext()).newPage();
  await p.goto(B + "/login");
  await p.getByRole("link", { name: "Forgot your password?" }).click();
  await p.waitForURL("**/forgot-password");
  ok(await vis(p.getByRole("heading", { name: "Reset your password" })), "login links to forgot-password");

  await p.fill("input[name=email]", "nobody@example.com"); await p.getByRole("button", { name: "Send reset link" }).click();
  ok(await vis(p.getByText(/If an account exists for/)), "unknown email gets the same generic confirmation");
  ok(await none(toUser("nobody@example.com")), "…and no email is sent to unknown addresses");

  await p.goto(B + "/forgot-password");
  await p.locator("form").evaluate((f) => (f.noValidate = true)); // bypass native validation to hit the server check
  await p.fill("input[name=email]", "not-an-email"); await p.getByRole("button", { name: "Send reset link" }).click();
  ok(await vis(p.getByText("Enter a valid email address.")), "malformed email rejected");

  const live = await login(STUDENT, "Password123!", "/dashboard"); // a session that must die on reset
  await p.goto(B + "/forgot-password");
  await p.fill("input[name=email]", STUDENT); await p.getByRole("button", { name: "Send reset link" }).click();
  ok(await vis(p.getByText(/If an account exists for/)), "known email gets the identical confirmation");
  const m1 = await waitMail(toUser(STUDENT));
  ok(!!m1, "reset email delivered through SMTP");
  ok(m1.subject === "Reset your HuzefAI password" && m1.from.includes("noreply@huzefai.test"), "subject and From (MAIL_FROM)");
  const tok1 = tokenFrom(m1);
  ok(tok1 && tok1.length >= 43, "link carries a 256-bit token");
  ok(m1.text.includes(`${B}/reset-password/${tok1}`) && m1.html.includes(`${B}/reset-password/${tok1}`), "link uses APP_URL in both text and HTML parts");
  const stored = sql(`select "tokenHash" from "PasswordResetToken"`);
  ok(/^[0-9a-f]{64}$/.test(stored) && !stored.includes(tok1), "only a SHA-256 of the token is stored");

  await p.fill("input[name=email]", STUDENT).catch(() => {});
  await p.goto(B + "/forgot-password"); await p.fill("input[name=email]", STUDENT); await p.getByRole("button", { name: "Send reset link" }).click();
  await p.getByText(/If an account exists for/).waitFor();
  ok(await none((m) => toUser(STUDENT)(m) && m !== m1, 2000) && sql(`select count(*) from "PasswordResetToken"`) === "1", "cooldown: a second request within a minute sends nothing");

  // reset page behaviour
  await p.goto(`${B}/reset-password/${tok1}`);
  ok(await vis(p.getByRole("heading", { name: "Choose a new password" })), "valid link shows the form");
  await p.locator("input[name=password]").evaluate((el) => el.removeAttribute("minlength")); await p.locator("input[name=confirm]").evaluate((el) => el.removeAttribute("minlength"));
  await p.fill("input[name=password]", "short"); await p.fill("input[name=confirm]", "short"); await p.getByRole("button", { name: "Update password" }).click();
  ok(await vis(p.getByText(/at least 10 characters/)), "short password rejected by the server");
  await p.fill("input[name=password]", "BrandNewPass1!"); await p.fill("input[name=confirm]", "Different1234!"); await p.getByRole("button", { name: "Update password" }).click();
  ok(await vis(p.getByText("The two passwords don't match.")), "mismatched confirmation rejected");
  ok(sql(`select count(*) from "PasswordResetToken" where "usedAt" is not null`) === "0", "failed attempts don't burn the link");
  await p.fill("input[name=password]", "BrandNewPass1!"); await p.fill("input[name=confirm]", "BrandNewPass1!"); await p.getByRole("button", { name: "Update password" }).click();
  await p.waitForURL(/\/login\?reason=reset/);
  ok(await vis(p.getByText("Password updated. Sign in with your new password.")), "success redirects to login with a confirmation");

  await live.page.goto(B + "/dashboard");
  ok(await live.page.waitForURL(/\/login\?reason=password/, { timeout: 8000 }).then(() => true, () => false) && await vis(live.page.getByText(/password was changed/)), "an already-signed-in session is ended by the reset");
  ok((await (await login(STUDENT, "Password123!")).page.locator("form [role=alert]").waitFor({ timeout: 6000 }).then(() => true, () => false)), "old password no longer works");
  await login(STUDENT, "BrandNewPass1!", "/dashboard"); ok(true, "new password works");
  ok(sql(`select count(*) from "AuditLog" where action='user.password_reset'`) === "1", "reset is audit-logged");

  await p.goto(`${B}/reset-password/${tok1}`);
  ok(await vis(p.getByText(/invalid, has already been used, or has expired/)), "used link can't be reused");
  await p.goto(`${B}/reset-password/not-a-real-token`);
  ok(await vis(p.getByText(/invalid, has already been used, or has expired/)), "garbage token shows the expired page");

  // newer link supersedes older; expiry; suspended accounts
  const reqReset = async (email) => { await p.goto(B + "/forgot-password"); await p.fill("input[name=email]", email); await p.getByRole("button", { name: "Send reset link" }).click(); await p.getByText(/If an account exists for/).waitFor(); };
  inbox.length = 0; sql(`delete from "PasswordResetToken"`);
  await reqReset(STUDENT); const mA = await waitMail(toUser(STUDENT));
  sql(`update "PasswordResetToken" set "createdAt" = now() - interval '5 minutes'`); // step past the cooldown
  await reqReset(STUDENT); const mB = await waitMail((m) => toUser(STUDENT)(m) && m !== mA);
  const tA = tokenFrom(mA), tB = tokenFrom(mB);
  await p.goto(`${B}/reset-password/${tA}`); ok(await vis(p.getByText(/invalid, has already been used, or has expired/)), "requesting a new link invalidates the previous one");
  await p.goto(`${B}/reset-password/${tB}`); ok(await vis(p.getByRole("heading", { name: "Choose a new password" })), "the newest link works");
  sql(`update "PasswordResetToken" set "expiresAt" = now() - interval '1 minute'`);
  await p.goto(`${B}/reset-password/${tB}`); ok(await vis(p.getByText(/invalid, has already been used, or has expired/)), "expired link rejected");
  inbox.length = 0; sql(`update "User" set status='SUSPENDED' where email='${STUDENT}'; delete from "PasswordResetToken"`);
  await reqReset(STUDENT); ok(await none(toUser(STUDENT)), "suspended accounts get no reset email (same response shown)");
  sql(`update "User" set status='ACTIVE' where email='${STUDENT}'`);

  // restore the student's original password for the rest of the run
  sql(`update "User" set "passwordHash"='${snap[STUDENT]}', "passwordChangedAt"=null where email='${STUDENT}'`);

  // =============== B. account page ===============
  const anon = await (await br.newContext()).newPage(); await anon.goto(B + "/account");
  ok(/\/login\?callbackUrl=%2Faccount/.test(anon.url()), "anonymous /account -> login");
  const t2 = await login("trainer2@huzefai.dev", "Password123!", "/trainer");
  await t2.page.getByRole("link", { name: "Account", exact: true }).click(); await t2.page.waitForURL("**/account");
  ok(await vis(t2.page.getByText("trainer2@huzefai.dev")) && await vis(t2.page.getByRole("heading", { name: "Email notifications" })), "account page reachable from the nav (trainer)");
  await t2.page.getByLabel("Email me my notifications").uncheck(); await t2.page.getByRole("button", { name: "Save" }).click();
  ok(await vis(t2.page.getByText(/Email notifications are off/)) && sql(`select "emailNotifications" from "User" where email='trainer2@huzefai.dev'`) === "f", "toggle off persists");
  await t2.page.reload(); ok(!(await t2.page.getByLabel("Email me my notifications").isChecked()), "…and is remembered on reload");
  const cp = t2.page.locator("section[aria-label='Change password']");
  const fill = async (cur, nw, conf) => { await cp.locator("input[name=current]").fill(cur); await cp.locator("input[name=newPassword]").fill(nw); await cp.locator("input[name=confirm]").fill(conf); await cp.getByRole("button", { name: "Change password" }).click(); };
  await fill("wrong-password", "AnotherGood123!", "AnotherGood123!"); ok(await vis(t2.page.getByText("Your current password is incorrect.")), "wrong current password rejected");
  await fill("Password123!", "AnotherGood123!", "Mismatch123456!"); ok(await vis(t2.page.getByText(/don't match/)), "mismatched confirmation rejected");
  await fill("Password123!", "Password123!", "Password123!"); ok(await vis(t2.page.getByText(/different from the current/)), "reusing the current password rejected");
  const other = await login("trainer2@huzefai.dev", "Password123!", "/trainer");
  await fill("Password123!", "AnotherGood123!", "AnotherGood123!");
  await t2.page.waitForURL(/\/login\?reason=password/);
  ok(await vis(t2.page.getByText(/password was changed/)), "changing the password signs you out with an explanation");
  await other.page.goto(B + "/trainer/batches");
  ok(await other.page.waitForURL(/\/login\?reason=password/, { timeout: 8000 }).then(() => true, () => false), "…and signs out your other sessions too");
  await login("trainer2@huzefai.dev", "AnotherGood123!", "/trainer"); ok(true, "new password works");
  ok(sql(`select count(*) from "AuditLog" where action='user.change_password'`) === "1", "password change audit-logged");

  // =============== C. notification emails ===============
  inbox.length = 0;
  const sam = sql(`select id from "User" where email='${STUDENT}'`), project = sql(`select id from "Project" limit 1`), assignment = sql(`select id from "Assignment" limit 1`);
  sql(`insert into "StudentProject"(id,"studentId","projectId",status,"updatedAt") values ('em-sp','${sam}','${project}','IN_PROGRESS',now())`);
  const st = await login(STUDENT, "Password123!", "/dashboard"); const s = st.page;
  const tr = await login(TRAINER, "Password123!", "/trainer"); const t = tr.page;

  await s.goto(`${B}/dashboard/courses/devops-foundations/projects/${project}`);
  await s.fill("input[name=repoUrl]", "https://github.com/sam/project"); await s.getByRole("button", { name: "Submit for review" }).click();
  await s.getByText(/waiting for a trainer/).waitFor();
  const mSub = await waitMail(toUser(TRAINER));
  ok(!!mSub && /Sam Student submitted "Containerize/.test(mSub.subject), "trainer is emailed when a project is submitted");
  ok(mSub.text.includes(`${B}/trainer/reviews/em-sp`), "…with a deep link to the review page");
  ok(await none(toUser(STUDENT), 500), "…and the student isn't emailed about their own submission");

  await t.goto(`${B}/trainer/reviews/em-sp`);
  await t.check("input[value=APPROVED]"); await t.fill("input[name=score]", "92"); await t.fill("textarea[name=feedback]", "Excellent Dockerfile, clean CI.");
  await t.getByRole("button", { name: "Submit review" }).click(); await t.waitForURL(B + "/trainer", { waitUntil: "commit" });
  const mRev = await waitMail((m) => toUser(STUDENT)(m) && /was approved/.test(m.subject));
  ok(!!mRev && mRev.text.includes("Excellent Dockerfile, clean CI.") && mRev.text.includes("92/100"), "student is emailed the review decision with feedback and score");
  ok(mRev.text.includes(`${B}/dashboard/courses/devops-foundations/projects/${project}`), "…with a link to the project page");

  await s.goto(`${B}/dashboard/courses/devops-foundations/assignments/${assignment}`);
  await s.fill("textarea[name=answer]", "An image is a template; a container is a running instance."); await s.getByRole("button", { name: "Submit assignment" }).click();
  await s.getByText(/Submitted .* UTC/).waitFor();
  const mAs = await waitMail((m) => toUser(TRAINER)(m) && /submitted "Docker quiz/.test(m.subject));
  ok(!!mAs, "trainer is emailed when an assignment is submitted");
  const subId = sql(`select id from "AssignmentSubmission"`);
  await t.goto(`${B}/trainer/assignments/${subId}`); await t.fill("input[name=score]", "18"); await t.fill("textarea[name=feedback]", "Spot on.");
  await t.getByRole("button", { name: "Submit grade" }).click(); await t.waitForURL(B + "/trainer/assignments", { waitUntil: "commit" });
  const mGr = await waitMail((m) => toUser(STUDENT)(m) && /graded: 18\/20/.test(m.subject));
  ok(!!mGr && mGr.text.includes("Spot on."), "student is emailed the grade with feedback");

  // announcements: batch targeting, HTML safety, opt-out
  await t.goto(`${B}/trainer/announcements`);
  const nf = t.locator("section[aria-label='New announcement']");
  await nf.locator("input[name=title]").fill("Lab <b>moved</b>"); await nf.locator("textarea[name=body]").fill("Bring a laptop.\n<script>alert(1)</script>");
  await nf.getByRole("button", { name: "Send announcement" }).click(); await t.getByText("Sent to 1 student.").waitFor();
  const mAn = await waitMail((m) => toUser(STUDENT)(m) && /New announcement/.test(m.subject));
  ok(!!mAn, "batch announcement emails the batch's student");
  ok(!mAn.html.includes("<script>") && mAn.html.includes("&lt;script&gt;") && !mAn.html.includes("<b>moved</b>"), "announcement content is HTML-escaped in the email");
  ok(await none((m) => toUser("student2@huzefai.dev")(m), 1000), "students outside the batch aren't emailed");
  ok(mAn.text.includes(`${B}/account`), "every notification email links to the opt-out page");

  await s.goto(B + "/account"); await s.getByLabel("Email me my notifications").uncheck(); await s.getByRole("button", { name: "Save" }).click();
  await s.getByText(/Email notifications are off/).waitFor();
  const before = inbox.length;
  await t.goto(`${B}/trainer/announcements`); await nf.locator("input[name=title]").fill("Second note"); await nf.locator("textarea[name=body]").fill("Opt-out test."); await nf.getByRole("button", { name: "Send announcement" }).click();
  await t.getByText("Sent to 1 student.").waitFor();
  ok(await none((m) => toUser(STUDENT)(m) && /Second note/.test(m.subject), 2500) && inbox.length === before, "opted-out students get no email, but still get the in-app notification");
  ok(sql(`select count(*) from "Notification" n join "User" u on u.id=n."userId" where u.email='${STUDENT}' and n.message like '%Second note%'`) === "1", "in-app notification still created for opted-out student");
  await s.getByLabel("Email me my notifications").check(); await s.getByRole("button", { name: "Save" }).click(); await s.getByText("Email notifications are on.").waitFor();

  // certificate email: project approved above; finish the lessons
  const last = sql(`select id from "Lesson" where title='Build your first image'`);
  sql(`insert into "LessonProgress"(id,"studentId","lessonId","completedAt") select 'emlp'||row_number() over (), '${sam}', id, now() from "Lesson" where title<>'Build your first image'`);
  await s.goto(`${B}/dashboard/courses/devops-foundations/lessons/${last}`); await s.getByRole("button", { name: "Mark as complete" }).click(); await s.getByRole("button", { name: /Completed/ }).waitFor();
  const mCert = await waitMail((m) => toUser(STUDENT)(m) && /earned a certificate/.test(m.subject));
  ok(!!mCert && /HZ-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/.test(mCert.text), "certificate email contains the code");

  // a mail outage must never break the action that triggered it
  await new Promise((r) => sink.close(r));
  sql(`delete from "AssignmentSubmission"`);
  await s.goto(`${B}/dashboard/courses/devops-foundations/assignments/${assignment}`);
  await s.fill("textarea[name=answer]", "Submitted while the mail server is down."); await s.getByRole("button", { name: "Submit assignment" }).click();
  ok(await vis(s.getByText(/Submitted .* UTC/)) && sql(`select count(*) from "AssignmentSubmission"`) === "1", "submitting still works when SMTP is down");
  await sleep(1500);
  ok(/\[mail\] failed to email trainer@huzefai\.dev/.test(app.log), "…and the failure is logged server-side");
})().catch((e) => { console.error("ERR", e.message.split("\n").slice(0, 3).join(" | ")); process.exitCode = 1; }).finally(async () => {
  try { await br?.close(); } catch {}
  try { app?.kill(); } catch {}
  try { sink?.close(); } catch {}
  try { cleanup(); } catch {}
  try { fs.rmSync("storage", { recursive: true, force: true }); } catch {}
  process.exit(process.exitCode ?? 0);
});
