// Browser end-to-end suite. Needs: a running app (E2E_BASE_URL, default http://localhost:3100),
// a freshly seeded dev database (E2E_DATABASE_URL), and `playwright` with Chromium installed.
const DB = process.env.E2E_DATABASE_URL ?? "postgresql://huzefai:huzefai_dev@localhost:5432/huzefai";
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const B = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const sql = (q) => execSync(`psql -At "${DB}" -c "${q.replace(/"/g, '\\"')}"`).toString().trim();
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const vis = async (loc, t = 8000) => { try { await loc.first().waitFor({ timeout: t }); return true; } catch { return false; } };
async function login(br, email) {
  const ctx = await br.newContext(); const page = await ctx.newPage();
  await page.goto(B + "/login");
  await page.fill("input[name=email]", email); await page.fill("input[name=password]", "Password123!");
  await page.click("form button");
  const home = email.startsWith("admin") ? "/admin" : email.startsWith("trainer") ? "/trainer" : "/dashboard";
  await page.waitForURL(B + home, { waitUntil: "commit" });
  await page.locator("header").waitFor();
  return { ctx, page };
}
const cleanup = () => sql(`delete from "StudentProject"; delete from "AssignmentSubmission"; delete from "LessonProgress"; delete from "Notification"; delete from "Enrollment" where "studentId" = (select id from "User" where email='student2@huzefai.dev')`);

(async () => {
  cleanup();
  // ---- seed known state
  const sam = sql(`select id from "User" where email='student@huzefai.dev'`);
  const s2 = sql(`select id from "User" where email='student2@huzefai.dev'`);
  const trainer = sql(`select id from "User" where email='trainer@huzefai.dev'`);
  const course = sql(`select id from "Course" limit 1`);
  const batch = sql(`select id from "Batch" limit 1`);
  const project = sql(`select id from "Project" limit 1`);
  const assignment = sql(`select id from "Assignment" limit 1`);
  sql(`insert into "Enrollment"(id,"studentId","courseId","batchId",status) values ('e2e-enr','${s2}','${course}','${batch}','ACTIVE')`);
  sql(`insert into "LessonProgress"(id,"studentId","lessonId","completedAt") select 'lp'||row_number() over (), '${sam}', l.id, now() from "Lesson" l order by l.title limit 2`);
  sql(`insert into "StudentProject"(id,"studentId","projectId",status,"updatedAt") values ('e2e-sp','${sam}','${project}','SUBMITTED',now())`);
  sql(`insert into "Submission"(id,"studentProjectId",version,"repoUrl","submittedAt") values ('e2e-sub','e2e-sp',1,'https://github.com/x/y',now())`);
  sql(`insert into "AssignmentSubmission"(id,"assignmentId","studentId",answer,"submittedAt") values ('e2e-as','${assignment}','${sam}','answer',now())`);
  sql(`insert into "Notification"(id,"userId",type,message,link) values ('n1','${trainer}','SUBMISSION','Sam submitted a project','/trainer/reviews/e2e-sp'),('n2','${trainer}','ASSIGNMENT','Sam submitted an assignment','/trainer/assignments/e2e-as')`);

  const br = await chromium.launch();
  const tr = await login(br, "trainer@huzefai.dev"); const t = tr.page;

  // ---- overview
  await t.goto(B + "/trainer");
  ok(await vis(t.getByRole("heading", { name: /Welcome, Tara Trainer/ })), "overview loads");
  const sum = await t.locator("section[aria-label=Summary]").innerText();
  ok(/(^|\D)1\s*Projects to review/.test(sum), "stat: 1 project to review");
  ok(/(^|\D)1\s*Assignments to grade/.test(sum), "stat: 1 assignment to grade");
  ok(/(^|\D)1\s*Batches/.test(sum), "stat: 1 batch");
  ok(/(^|\D)2\s*Students/.test(sum), "stat: 2 students");
  ok(await vis(t.getByRole("link", { name: /Containerize and deploy/ })), "next-to-review preview lists project");
  ok(await vis(t.getByText("Sam submitted a project")), "notifications listed");
  ok(await vis(t.locator("#notif-h span", { hasText: "2" })), "unread badge shows 2");
  await t.getByRole("button", { name: "Mark all read" }).click();
  await t.getByRole("button", { name: "Mark all read" }).waitFor({ state: "detached" }).catch(() => {});
  ok((await t.getByRole("button", { name: "Mark all read" }).count()) === 0, "mark all read clears badge/button");
  ok(sql(`select count(*) from "Notification" where "readAt" is null`) === "0", "DB: notifications marked read");

  // ---- batches
  await t.getByRole("link", { name: "Batches", exact: true }).first().click();
  await t.waitForURL("**/trainer/batches");
  await t.getByRole("link", { name: /Batch 1/ }).click();
  ok(await vis(t.getByRole("heading", { name: /Batch 1/ })), "batch detail opens");
  const rowSam = t.locator("tr", { hasText: "Sam Student" });
  ok(await vis(rowSam.getByText("2/4 · 50%")), "Sam progress 2/4 · 50%");
  ok(await vis(rowSam.getByText("Submitted")), "Sam project status Submitted");
  ok(await vis(rowSam.getByText("1 to grade")), "Sam has 1 assignment to grade");
  const rowO = t.locator("tr", { hasText: "Other Student" });
  ok(await vis(rowO.getByText("No activity")), "inactive student shows No activity");
  ok(await vis(rowO.getByText("Inactive 7d+")), "inactive student flagged");
  ok((await rowSam.getByText("Inactive 7d+").count()) === 0, "active student not flagged");
  await rowSam.getByRole("link", { name: "Review" }).click();
  await t.waitForURL("**/trainer/reviews/e2e-sp");
  ok(await vis(t.getByRole("heading", { name: /Containerize/ })), "Review link opens the submission");

  // ---- scoping
  const t2 = await login(br, "trainer2@huzefai.dev");
  await t2.page.goto(B + "/trainer");
  const sum2 = await t2.page.locator("section[aria-label=Summary]").innerText();
  ok(/(^|\D)0\s*Batches/.test(sum2) && /(^|\D)0\s*Students/.test(sum2) && /(^|\D)0\s*Projects to review/.test(sum2), "unassigned trainer sees all zeros");
  ok(await vis(t2.page.getByText("aren't assigned to any batch")), "unassigned trainer: no batches message");
  await t2.page.goto(`${B}/trainer/batches/${batch}`);
  ok(await vis(t2.page.getByText(/could not be found/i)), "unassigned trainer can't open someone else's batch");
  ok(!(await t2.page.content()).includes("Sam Student"), "no student data leaked");
  const st = await login(br, "student@huzefai.dev");
  await st.page.goto(B + "/trainer/batches");
  ok(/\/dashboard$/.test(st.page.url()), "student redirected away from /trainer/batches");
  const anon = await (await br.newContext()).newPage();
  await anon.goto(B + `/trainer/batches/${batch}`);
  ok(/\/login/.test(anon.url()), "anonymous redirected to login");
  await br.close();
})().catch((e) => { console.error("ERR", e.message); process.exitCode = 1; }).finally(() => { try { cleanup(); } catch {} });
