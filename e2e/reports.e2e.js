// Browser end-to-end suite. Needs: a running app (E2E_BASE_URL, default http://localhost:3100),
// a freshly seeded dev database (E2E_DATABASE_URL), and `playwright` with Chromium installed.
const DB = process.env.E2E_DATABASE_URL ?? "postgresql://huzefai:huzefai_dev@localhost:5432/huzefai";
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const B = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const sql = (q) => execSync(`psql -At "${DB}" -c "${q.replace(/"/g, '\\"')}"`).toString().trim();
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const vis = async (loc, t = 8000) => { try { await loc.first().waitFor({ timeout: t }); return true; } catch { return false; } };
const EVIL = '=HYPERLINK("http://evil.example")';
const cleanup = () => sql(`delete from "Certificate"; delete from "AssignmentSubmission"; delete from "StudentProject"; delete from "LessonProgress"; delete from "Enrollment" where id='rpt-enr'; update "User" set name='Other Student' where email='student2@huzefai.dev'`);
let br;
async function login(email, home) {
  const ctx = await br.newContext(); const page = await ctx.newPage();
  await page.goto(B + "/login");
  await page.fill("input[name=email]", email); await page.fill("input[name=password]", "Password123!");
  await page.click("form button");
  await page.waitForURL(B + home, { waitUntil: "commit" }); await page.locator("header").waitFor();
  return { ctx, page };
}
const lines = (csv) => csv.replace("﻿", "").trim().split("\r\n");

(async () => {
  cleanup();
  br = await chromium.launch();
  const sam = sql(`select id from "User" where email='student@huzefai.dev'`);
  const s2 = sql(`select id from "User" where email='student2@huzefai.dev'`);
  const course = sql(`select id from "Course" limit 1`), batch = sql(`select id from "Batch" limit 1`);
  const project = sql(`select id from "Project" limit 1`), assignment = sql(`select id from "Assignment" limit 1`);
  // Sam: 2/4 lessons, graded assignment 15/20. student2: 4/4 lessons, project approved, certificate, hostile name.
  sql(`insert into "Enrollment"(id,"studentId","courseId","batchId",status) values ('rpt-enr','${s2}','${course}','${batch}','ACTIVE')`);
  sql(`insert into "LessonProgress"(id,"studentId","lessonId","completedAt") select 'rp-a'||row_number() over (), '${sam}', id, now() from "Lesson" order by title limit 2`);
  sql(`insert into "LessonProgress"(id,"studentId","lessonId","completedAt") select 'rp-b'||row_number() over (), '${s2}', id, now() from "Lesson"`);
  sql(`insert into "StudentProject"(id,"studentId","projectId",status,"updatedAt") values ('rpt-sp','${s2}','${project}','APPROVED',now())`);
  sql(`insert into "AssignmentSubmission"(id,"assignmentId","studentId",answer,score,"gradedAt","submittedAt") values ('rpt-as','${assignment}','${sam}','a',15,now(),now())`);
  sql(`insert into "Certificate"(id,code,"studentId","courseId") values ('rpt-cert','HZ-RPT1-RPT1-RPT1','${s2}','${course}')`);
  sql(`update "User" set name='${EVIL.replace(/'/g, "''")}' where id='${s2}'`);

  // ===== admin page =====
  const ad = await login("admin@huzefai.dev", "/admin"); const a = ad.page;
  await a.goto(B + "/admin/reports");
  ok(await vis(a.getByRole("heading", { name: "Reports" })), "reports page loads");
  const cRow = a.locator("section[aria-label='By course'] tbody tr").first();
  const ct = await cRow.innerText();
  ok(/DevOps Foundations/.test(ct) && /\t2\t/.test(ct), "course row: DevOps Foundations, 2 enrolled");
  ok(/1 \(50%\)/.test(ct), "course row: 1 certified (50%)");
  ok(/\t75%\t/.test(ct), "course row: avg lessons 75% ((50+100)/2)");
  ok(/1\/2/.test(ct), "course row: projects approved 1/2");
  ok(/75%\s*$/.test(ct.replace(/CSV.*/s, "").trim()) || (ct.match(/75%/g) ?? []).length >= 2, "course row: avg assignment 75% (15/20; ungraded student ignored)");
  const bt = await a.locator("section[aria-label='By batch'] tbody tr").first().innerText();
  ok(/Batch 1/.test(bt) && /1 \(50%\)/.test(bt) && /1\/2/.test(bt), "batch row matches course numbers");

  // ===== admin CSV =====
  const [dl] = await Promise.all([a.waitForEvent("download"), a.getByRole("link", { name: "Download all students (CSV)" }).click()]);
  ok(dl.suggestedFilename() === "huzefai-progress.csv", "download via button has the expected filename");
  const csv = fs.readFileSync(await dl.path(), "utf8");
  const L = lines(csv);
  ok(csv.startsWith("﻿"), "CSV has UTF-8 BOM");
  ok(L.length === 3, "CSV: header + 2 rows");
  ok(L[0].startsWith("Student,Email,Course,Batch,Enrollment"), "CSV header");
  ok(L.some((l) => l.startsWith("Sam Student,student@huzefai.dev,DevOps Foundations,") && /,2,4,50,0,1,1,75,,$/.test(l)), "Sam's row: 2/4 lessons 50%, 0/1 projects, 1 graded, 75%, no certificate");
  ok(L.some((l) => /,4,4,100,1,1,0,,HZ-RPT1-RPT1-RPT1,valid$/.test(l)), "student2's row: 4/4, project approved, certificate valid");
  ok(!/(^|\r\n)=HYPERLINK/.test(csv) && csv.includes(`"'=HYPERLINK(""http://evil.example"")"`), "hostile name is neutralised (leading ' and quoted)");

  const get = async (ctx, url, opts = {}) => ctx.request.get(B + url, { maxRedirects: 0, ...opts });
  const byCourse = await (await get(ad.ctx, `/admin/reports/export?courseId=${course}`)).text();
  const byBatch = await (await get(ad.ctx, `/admin/reports/export?batchId=${batch}`)).text();
  const byNone = await (await get(ad.ctx, `/admin/reports/export?courseId=nope`)).text();
  ok(lines(byCourse).length === 3 && lines(byBatch).length === 3, "course and batch filters return the matching rows");
  ok(lines(byNone).length === 1, "unknown filter -> header only");

  // ===== trainer export =====
  const tr = await login("trainer@huzefai.dev", "/trainer"); const t = tr.page;
  await t.goto(`${B}/trainer/batches/${batch}`);
  const [tdl] = await Promise.all([t.waitForEvent("download"), t.getByRole("link", { name: "Download progress (CSV)" }).click()]);
  const tcsv = fs.readFileSync(await tdl.path(), "utf8");
  ok(tdl.suggestedFilename() === "batch-progress.csv" && lines(tcsv).length === 3, "trainer downloads their batch CSV (2 students)");
  ok(!/(^|\r\n)=HYPERLINK/.test(tcsv), "trainer CSV is also formula-safe");
  const t2 = await login("trainer2@huzefai.dev", "/trainer");
  ok((await get(t2.ctx, `/trainer/batches/${batch}/export`)).status() === 404, "unassigned trainer -> 404 on someone else's batch");
  await t2.page.goto(`${B}/trainer/batches/${batch}`);
  ok(await vis(t2.page.getByText(/could not be found/i)), "unassigned trainer has no batch page either");

  // ===== boundaries =====
  const st = await login("student@huzefai.dev", "/dashboard");
  ok((await get(st.ctx, "/admin/reports/export")).status() === 307, "student can't reach admin export (redirected)");
  ok((await get(st.ctx, `/trainer/batches/${batch}/export`)).status() === 307, "student can't reach trainer export (redirected)");
  ok((await get(tr.ctx, "/admin/reports/export")).status() === 307, "trainer can't reach admin export (redirected)");
  ok((await get(ad.ctx, `/trainer/batches/${batch}/export`)).status() === 307, "admin is redirected away from the trainer route");
  const anon = await br.newContext();
  ok((await get(anon, "/admin/reports/export")).status() === 307, "anonymous admin export -> login redirect");
  await a.goto(B + "/admin/reports"); await st.page.goto(B + "/admin/reports");
  ok(/\/dashboard$/.test(st.page.url()), "student redirected away from /admin/reports");

  // ===== revoked certificate + dropped enrollment =====
  sql(`update "Certificate" set "revokedAt"=now()`);
  sql(`update "Enrollment" set status='DROPPED' where id='rpt-enr'`);
  await a.goto(B + "/admin/reports");
  await a.locator("section[aria-label='By course'] tbody tr").first().waitFor();
  const ct2 = await a.locator("section[aria-label='By course'] tbody tr").first().innerText();
  ok(/\t1\t/.test(ct2) && /0 \(0%\)/.test(ct2), "dropped student excluded from enrolled; revoked certificate not counted as certified");
  const csv2 = lines(await (await get(ad.ctx, "/admin/reports/export")).text());
  ok(csv2.length === 3 && csv2.some((l) => /,dropped,/.test(l) && /revoked$/.test(l)), "CSV still lists the dropped student, with the certificate marked revoked");
})().catch((e) => { console.error("ERR", e.message.split("\n")[0]); process.exitCode = 1; }).finally(async () => { try { cleanup(); } catch {} try { await br.close(); } catch {} });
