// Browser end-to-end suite. Needs: a running app (E2E_BASE_URL, default http://localhost:3100),
// a freshly seeded dev database (E2E_DATABASE_URL), and `playwright` with Chromium installed.
const DB = process.env.E2E_DATABASE_URL ?? "postgresql://huzefai:huzefai_dev@localhost:5432/huzefai";
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const B = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const sql = (q) => execSync(`psql -At "${DB}" -c "${q.replace(/"/g, '\\"')}"`).toString().trim();
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const vis = async (loc, t = 8000) => { try { await loc.first().waitFor({ timeout: t }); return true; } catch { return false; } };
const cleanup = () => sql(`delete from "Certificate"; delete from "Announcement"; delete from "Notification"; delete from "StudentProject"; delete from "LessonProgress"; delete from "AssignmentSubmission"; delete from "AuditLog"; update "Enrollment" set status='ACTIVE' where status='COMPLETED'`);
let br;
async function login(email, home) {
  const ctx = await br.newContext(); const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto(B + "/login");
  await page.fill("input[name=email]", email); await page.fill("input[name=password]", "Password123!");
  await page.click("form button");
  await page.waitForURL(B + home, { waitUntil: "commit" }); await page.locator("header").waitFor();
  return { ctx, page };
}

(async () => {
  cleanup();
  br = await chromium.launch();
  const sam = await login("student@huzefai.dev", "/dashboard");
  const s2 = await login("student2@huzefai.dev", "/dashboard");
  const tr = await login("trainer@huzefai.dev", "/trainer");
  const t2 = await login("trainer2@huzefai.dev", "/trainer");
  const ad = await login("admin@huzefai.dev", "/admin");
  const nUnread = (email) => sql(`select count(*) from "Notification" n join "User" u on u.id=n."userId" where u.email='${email}' and n."readAt" is null`);

  // ================= ANNOUNCEMENTS =================
  await tr.page.goto(B + "/trainer/announcements");
  const nf = tr.page.locator("section[aria-label='New announcement']");
  await nf.locator("input[name=title]").fill("E2E9 Batch note");
  await nf.locator("textarea[name=body]").fill("Class moves to 10am on Friday.");
  await nf.getByRole("button", { name: "Send announcement" }).click();
  ok(await vis(tr.page.getByText("Sent to 1 student.")), "trainer posts to own batch -> 1 recipient");
  ok(nUnread("student@huzefai.dev") === "1" && nUnread("student2@huzefai.dev") === "0", "only the batch's student was notified");

  await sam.page.goto(B + "/dashboard");
  ok(await vis(sam.page.getByText("Announcement: E2E9 Batch note")), "student sees the notification on dashboard");
  ok(await vis(sam.page.locator("#notif-h span", { hasText: "1" })), "unread badge = 1");
  await sam.page.getByRole("link", { name: "Announcement: E2E9 Batch note" }).click();
  await sam.page.waitForURL("**/dashboard/announcements");
  ok(await vis(sam.page.getByText("Class moves to 10am on Friday.")), "notification link opens announcements; body shown");
  await s2.page.goto(B + "/dashboard/announcements");
  ok(await vis(s2.page.getByText("No announcements yet.")), "student outside the batch doesn't see it");
  await t2.page.goto(B + "/trainer/announcements");
  ok(await vis(t2.page.getByText(/aren.t assigned to any batch/)), "unassigned trainer has no posting form");
  ok(!(await t2.page.content()).includes("E2E9 Batch note"), "other trainer can't see the batch announcement");

  await ad.page.goto(B + "/admin/announcements");
  const af = ad.page.locator("section[aria-label='New announcement']");
  await af.locator("input[name=title]").fill("E2E9 Global");
  await af.locator("textarea[name=body]").fill("Platform maintenance on Sunday.");
  await af.getByRole("button", { name: "Send announcement" }).click();
  ok(await vis(ad.page.getByText("Sent to 2 students.")), "admin global announcement -> 2 recipients");
  await s2.page.goto(B + "/dashboard/announcements");
  ok(await vis(s2.page.getByText("E2E9 Global")), "global announcement reaches student outside the batch");

  await sam.page.goto(B + "/dashboard");
  await sam.page.getByRole("button", { name: "Mark all read" }).click();
  await sam.page.getByRole("button", { name: "Mark all read" }).waitFor({ state: "detached" }).catch(() => {});
  ok(nUnread("student@huzefai.dev") === "0", "student marks notifications read");

  await tr.page.goto(B + "/trainer/announcements");
  await tr.page.locator("li", { hasText: "E2E9 Batch note" }).waitFor();
  ok((await tr.page.locator("li", { hasText: "E2E9 Batch note" }).getByRole("button", { name: "Delete" }).count()) === 1, "trainer can delete own announcement");
  await tr.page.locator("li", { hasText: "E2E9 Batch note" }).getByRole("button", { name: "Delete" }).click();
  await tr.page.getByText("E2E9 Batch note").waitFor({ state: "detached" }).catch(() => {});
  ok(sql(`select count(*) from "Announcement" where title='E2E9 Batch note'`) === "0", "own announcement deleted");

  // ================= CERTIFICATES =================
  const lastLesson = sql(`select id from "Lesson" where title='Build your first image'`);
  const samId = sql(`select id from "User" where email='student@huzefai.dev'`);
  const project = sql(`select id from "Project" limit 1`);
  sql(`insert into "LessonProgress"(id,"studentId","lessonId","completedAt") select 'lp9'||row_number() over (), '${samId}', id, now() from "Lesson" where title<>'Build your first image'`);
  sql(`insert into "StudentProject"(id,"studentId","projectId",status,"updatedAt") values ('e2e9-sp','${samId}','${project}','APPROVED',now())`);
  sql(`insert into "Submission"(id,"studentProjectId",version,"repoUrl","submittedAt") values ('e2e9-sub','e2e9-sp',1,'https://github.com/x/y',now())`);

  await sam.page.goto(B + "/dashboard/certificates");
  ok(await vis(sam.page.getByText("Lessons 3/4 · Projects approved 1/1")), "in-progress card shows 3/4 lessons, 1/1 projects");
  ok(sql(`select count(*) from "Certificate"`) === "0", "no certificate while a lesson is outstanding");

  // trigger 1: completing the last lesson
  await sam.page.goto(`${B}/dashboard/courses/devops-foundations/lessons/${lastLesson}`);
  await sam.page.getByRole("button", { name: "Mark as complete" }).click();
  await sam.page.getByRole("button", { name: /Completed/ }).waitFor();
  ok(sql(`select count(*) from "Certificate"`) === "1", "last lesson completes -> certificate issued");
  const code = sql(`select code from "Certificate"`);
  ok(/^HZ-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/.test(code), "code format " + code);
  ok(sql(`select e.status from "Enrollment" e join "User" u on u.id=e."studentId" where u.email='student@huzefai.dev'`) === "COMPLETED", "enrollment marked COMPLETED");
  ok(sql(`select count(*) from "Notification" where type='CERTIFICATE'`) === "1", "student notified of certificate");
  await sam.page.goto(B + "/dashboard/certificates");
  ok(await vis(sam.page.getByText(code)), "student's certificates page lists the code");

  // public verification (anonymous)
  const anon = await (await br.newContext()).newPage();
  await anon.goto(`${B}/verify/${code.toLowerCase()}`);
  ok(await vis(anon.getByText("Valid certificate issued by HuzefAI")), "anonymous verify (lowercase code) -> valid");
  ok(await vis(anon.getByRole("heading", { name: "Sam Student" }, { exact: false }).or(anon.getByText("Sam Student"))) && (await vis(anon.getByText("DevOps Foundations"))), "verify page shows student + course");
  await anon.goto(`${B}/verify/HZ-AAAA-BBBB-CCCC`);
  ok(await vis(anon.getByText(/could not be found/i)), "unknown code -> not found");
  ok(!(await anon.content()).includes("Sam Student"), "no data leaked for unknown code");

  // revoke / no reissue / reinstate
  await ad.page.goto(B + "/admin/certificates");
  const row = ad.page.locator("li", { hasText: code });
  await row.locator("input[name=note]").fill("e2e reason");
  await row.getByRole("button", { name: "Revoke" }).click();
  ok(await vis(ad.page.locator("li", { hasText: code }).getByText("Reason: e2e reason")), "admin revokes with reason");
  await anon.goto(`${B}/verify/${code}`);
  ok(await vis(anon.getByText(/has been revoked/)), "public page shows revoked");
  await sam.page.goto(B + "/dashboard/certificates");
  ok(await vis(sam.page.getByText("Revoked", { exact: true })), "student sees Revoked badge");
  await sam.page.goto(`${B}/dashboard/courses/devops-foundations/lessons/${lastLesson}`);
  await sam.page.getByRole("button", { name: /Completed/ }).click();
  await sam.page.getByRole("button", { name: "Mark as complete" }).waitFor();
  await sam.page.getByRole("button", { name: "Mark as complete" }).click();
  await sam.page.getByRole("button", { name: /Completed/ }).waitFor();
  ok(sql(`select count(*) from "Certificate"`) === "1" && sql(`select "revokedAt" is not null from "Certificate"`) === "t", "re-completing a lesson does not undo the revocation or reissue");
  await ad.page.goto(B + "/admin/certificates");
  await ad.page.locator("li", { hasText: code }).getByRole("button", { name: "Reinstate" }).click();
  await ad.page.locator("li", { hasText: code }).getByText("valid", { exact: true }).waitFor();
  await anon.goto(`${B}/verify/${code}`);
  ok(await vis(anon.getByText("Valid certificate issued by HuzefAI")), "reinstated -> valid again");

  // trigger 2: project approval is the last step; and not eligible before that
  sql(`delete from "Certificate"; update "Enrollment" set status='ACTIVE'; update "StudentProject" set status='SUBMITTED'`);
  await sam.page.goto(`${B}/dashboard/courses/devops-foundations/lessons/${lastLesson}`);
  await sam.page.getByRole("button", { name: /Completed/ }).click();
  await sam.page.getByRole("button", { name: "Mark as complete" }).waitFor();
  await sam.page.getByRole("button", { name: "Mark as complete" }).click();
  await sam.page.getByRole("button", { name: /Completed/ }).waitFor();
  ok(sql(`select count(*) from "Certificate"`) === "0", "all lessons done but project unapproved -> no certificate");
  await tr.page.goto(`${B}/trainer/reviews/e2e9-sp`);
  await tr.page.check("input[value=APPROVED]");
  await tr.page.getByRole("button", { name: "Submit review" }).click();
  await tr.page.waitForURL(B + "/trainer", { waitUntil: "commit" });
  ok(sql(`select count(*) from "Certificate"`) === "1", "project approval completes the course -> certificate issued");
  ok(sql(`select count(*) from "AuditLog" where action='certificate.issue'`) === "2", "both issuances audited (lesson trigger + review trigger)");
  ok(sql(`select count(*) from "AuditLog" where action in ('certificate.revoke','certificate.reinstate')`) === "2", "revoke + reinstate audited");

  // role boundaries
  await sam.page.goto(B + "/admin/certificates"); ok(/\/dashboard$/.test(sam.page.url()), "student can't open admin certificates");
  await tr.page.goto(B + "/admin/announcements"); ok(/\/trainer$/.test(tr.page.url()), "trainer can't open admin announcements");
})().catch((e) => { console.error("ERR", e.message.split("\n")[0]); process.exitCode = 1; }).finally(async () => { try { cleanup(); } catch {} try { await br.close(); } catch {} });
