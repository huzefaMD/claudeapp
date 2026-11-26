// Browser end-to-end suite. Needs: a running app (E2E_BASE_URL, default http://localhost:3100),
// a freshly seeded dev database (E2E_DATABASE_URL), and `playwright` with Chromium installed.
const DB = process.env.E2E_DATABASE_URL ?? "postgresql://huzefai:huzefai_dev@localhost:5432/huzefai";
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const B = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const sql = (q) => execSync(`psql -At "${DB}" -c "${q}"`).toString().trim();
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
(async () => {
  sql(`delete from \\"AssignmentSubmission\\"; delete from \\"Notification\\"`);
  const aId = sql(`select id from \\"Assignment\\" limit 1`);
  const AURL = `${B}/dashboard/courses/devops-foundations/assignments/${aId}`;
  fs.writeFileSync("/tmp/answer.txt", "my notes file");
  fs.writeFileSync("/tmp/bad.exe", "MZ");
  const br = await chromium.launch();

  const st = await login(br, "student@huzefai.dev"); const s = st.page;
  await s.goto(`${B}/dashboard/courses/devops-foundations`);
  ok(await vis(s.getByText("Not submitted")), "course page lists assignment as Not submitted");
  await s.getByRole("link", { name: "Docker quiz write-up" }).click();
  ok(await vis(s.getByText(/Max score 20/)), "assignment page shows max score + due");

  await s.getByRole("button", { name: "Submit assignment" }).click();
  ok(await vis(s.getByText(/Write an answer or attach a file/)), "empty submission rejected");
  await s.fill("textarea[name=answer]", "An image is a template; a container runs it.");
  await s.setInputFiles("input[name=file]", "/tmp/bad.exe");
  await s.getByRole("button", { name: "Submit assignment" }).click();
  ok(await vis(s.getByText(/\.exe is not allowed/)), "disallowed file type rejected");
  ok((await s.inputValue("textarea[name=answer]")).startsWith("An image is a template"), "answer kept after error");

  await s.setInputFiles("input[name=file]", "/tmp/answer.txt");
  await s.getByRole("button", { name: "Submit assignment" }).click();
  ok(await vis(s.getByText(/Submitted .* UTC/)), "valid submission saved");
  const subId = sql(`select id from \\"AssignmentSubmission\\"`);
  ok(sql(`select count(*) from \\"AssignmentSubmission\\"`) === "1", "one submission row");
  const dl = await st.ctx.request.get(`${B}/api/assignment-files/${subId}`);
  ok(dl.status() === 200 && (await dl.text()) === "my notes file", "student downloads own file intact");

  // access control
  const t2 = await login(br, "trainer2@huzefai.dev");
  await t2.page.goto(`${B}/trainer/assignments/${subId}`);
  ok(await vis(t2.page.getByText(/could not be found/i)), "unassigned trainer can't open grading page");
  ok((await t2.ctx.request.get(`${B}/api/assignment-files/${subId}`)).status() === 404, "unassigned trainer file -> 404");
  const s2 = await login(br, "student2@huzefai.dev");
  ok((await s2.ctx.request.get(`${B}/api/assignment-files/${subId}`)).status() === 404, "other student file -> 404");
  await s2.page.goto(AURL);
  ok(await vis(s2.page.getByText(/could not be found/i)), "unenrolled student can't open assignment");
  ok((await (await br.newContext()).request.get(`${B}/api/assignment-files/${subId}`)).status() === 401, "anonymous file -> 401");

  // trainer opens grading page (reads version 1)
  const tr = await login(br, "trainer@huzefai.dev"); const t = tr.page;
  await t.goto(B + "/trainer/assignments");
  ok(await vis(t.getByText("1 submission waiting")), "trainer sees 1 waiting");
  await t.getByRole("link", { name: /Docker quiz write-up/ }).click();
  ok(await vis(t.getByText("An image is a template")), "trainer sees student's answer");

  // student edits while trainer is reviewing
  await s.reload();
  await s.fill("textarea[name=answer]", "Revised: image = template, container = running instance.");
  await s.getByRole("button", { name: "Update submission" }).click();
  ok(await vis(s.getByText("Saved. You can update it")), "student can update before grading");

  // stale grade refused; values kept
  await t.evaluate(() => document.querySelector("input[name=score]").removeAttribute("max")); // bypass browser validation: test the server check
  await t.fill("input[name=score]", "25");
  await t.fill("textarea[name=feedback]", "Nice work");
  await t.getByRole("button", { name: "Submit grade" }).click();
  ok(await vis(t.getByText(/can't exceed 20/)), "score above max rejected");
  ok((await t.inputValue("textarea[name=feedback]")) === "Nice work", "feedback kept after error");
  await t.fill("input[name=score]", "18");
  await t.getByRole("button", { name: "Submit grade" }).click();
  ok(await vis(t.getByText(/updated their answer while you were reviewing/)), "stale-version grade refused");
  ok(sql(`select gradedAt is null from \\"AssignmentSubmission\\"`.replace("gradedAt","\\\"gradedAt\\\"")) === "t", "nothing graded after stale attempt");

  // reload and grade properly
  await t.reload();
  ok(await vis(t.getByText("Revised: image = template")), "trainer sees revised answer after reload");
  await t.fill("input[name=score]", "18");
  await t.fill("textarea[name=feedback]", "Nice work");
  await t.getByRole("button", { name: "Submit grade" }).click();
  await t.waitForURL(B + "/trainer/assignments", { waitUntil: "commit" });
  ok(await vis(t.getByText("Nothing to grade right now")), "graded item leaves queue");

  // student sees grade
  await s.goto(AURL);
  ok(await vis(s.getByText("Score: 18/20")), "student sees score");
  ok(await vis(s.getByText("Nice work")), "student sees feedback");
  ok((await s.getByRole("button", { name: /Submit assignment|Update submission/ }).count()) === 0, "form hidden after grading");
  await s.goto(`${B}/dashboard/courses/devops-foundations`);
  ok(await vis(s.getByText("Graded 18/20")), "course page shows Graded 18/20");
  ok(sql(`select count(*) from \\"Notification\\" where type='ASSIGNMENT' and message like '%graded%'`) === "1", "student notified of grade");

  const ad = await login(br, "admin@huzefai.dev");
  ok((await ad.ctx.request.get(`${B}/api/assignment-files/${subId}`)).status() === 200, "admin can download file");
  await br.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
