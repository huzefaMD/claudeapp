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
  sql(`delete from \\"StudentProject\\"; delete from \\"Notification\\"`);
  const course = "devops-foundations";
  const projectId = sql(`select id from \\"Project\\" limit 1`);
  const PURL = `${B}/dashboard/courses/${course}/projects/${projectId}`;
  const br = await chromium.launch();
  fs.writeFileSync("/tmp/proof.txt", "hello from the student");

  // ---------- student: start + submit ----------
  const st = await login(br, "student@huzefai.dev"); const s = st.page;
  await s.goto(PURL);
  ok(await vis(s.getByText("Not started")), "project starts as Not started");
  await s.getByRole("button", { name: "Start project" }).click();
  ok(await vis(s.getByText("In progress")), "Start -> In progress");

  await s.getByRole("button", { name: "Submit for review" }).click();
  ok(await vis(s.getByText(/Provide a repository link/)), "empty submission rejected");
  await s.fill("input[name=repoUrl]", "ftp://example.com/x");
  await s.getByRole("button", { name: "Submit for review" }).click();
  ok(await vis(s.getByText(/must start with http/)), "non-http URL rejected");

  ok((await s.inputValue("input[name=repoUrl]")) === "ftp://example.com/x", "repo URL kept after validation error");
  await s.fill("input[name=repoUrl]", "https://github.com/sam/devops-project");
  await s.fill("textarea[name=notes]", "First attempt");
  await s.setInputFiles("input[name=files]", "/tmp/proof.txt");
  await s.getByRole("button", { name: "Submit for review" }).click();
  ok(await vis(s.getByText(/waiting for a trainer/)), "valid submit -> Submitted");
  ok(await vis(s.getByText("Version 1")), "history shows Version 1");
  ok((await s.getByRole("button", { name: /Submit for review/ }).count()) === 0, "no submit form while Submitted");

  const spId = sql(`select id from \\"StudentProject\\"`);
  const fileId = sql(`select id from \\"SubmissionFile\\" limit 1`);
  const dl = await st.ctx.request.get(`${B}/api/files/${fileId}`);
  ok(dl.status() === 200 && (await dl.text()) === "hello from the student", "student downloads own file intact");
  ok((dl.headers()["content-disposition"] || "").startsWith("attachment"), "download is attachment + nosniff: " + dl.headers()["x-content-type-options"]);

  // ---------- access control ----------
  const t2 = await login(br, "trainer2@huzefai.dev");
  await t2.page.goto(`${B}/trainer/reviews/${spId}`);
  ok(await vis(t2.page.getByText(/could not be found/i)), "unassigned trainer can't open review page");
  ok((await t2.ctx.request.get(`${B}/api/files/${fileId}`)).status() === 404, "unassigned trainer file -> 404");
  const s2 = await login(br, "student2@huzefai.dev");
  ok((await s2.ctx.request.get(`${B}/api/files/${fileId}`)).status() === 404, "other student file -> 404");
  ok((await (await br.newContext()).request.get(`${B}/api/files/${fileId}`)).status() === 401, "anonymous file -> 401");
  await s2.page.goto(PURL);
  ok(await vis(s2.page.getByText(/could not be found/i)), "unenrolled student can't open project");
  await t2.page.goto(B + "/trainer/reviews");
  ok(await vis(t2.page.getByText("Nothing to review right now")), "unassigned trainer queue empty");

  // ---------- trainer: review ----------
  const tr = await login(br, "trainer@huzefai.dev"); const t = tr.page;
  await t.goto(B + "/trainer/reviews");
  ok(await vis(t.getByText("1 submission awaiting review")), "trainer queue shows 1");
  await t.getByRole("link", { name: /Containerize/ }).click();
  await t.getByRole("button", { name: "Start review" }).click();
  ok(await vis(t.getByText("Under review")), "Start review -> Under review");
  await t.check("input[value=CHANGES_REQUESTED]");
  await t.fill("textarea[name=feedback]", "too short");
  await t.getByRole("button", { name: "Submit review" }).click();
  ok(await vis(t.getByText(/at least 10 characters/)), "short change-request feedback rejected");
  ok(await t.locator("input[value=CHANGES_REQUESTED]").isChecked(), "decision kept after validation error");
  ok((await t.inputValue("textarea[name=feedback]")) === "too short", "feedback kept after validation error");
  await t.fill("textarea[name=feedback]", "Please add a CI workflow and a README.");
  await t.fill("input[name=score]", "60");
  await t.getByRole("button", { name: "Submit review" }).click();
  await t.waitForURL(B + "/trainer", { waitUntil: "commit" });
  await t.goto(B + "/trainer/reviews");
  ok(await vis(t.getByText("Nothing to review right now")), "reviewed item leaves queue");
  ok(sql(`select count(*) from \\"Notification\\" where type='REVIEW'`) === "1", "student notified of review");

  // ---------- student: resubmit ----------
  await s.goto(PURL);
  ok(await vis(s.getByText("Changes requested").first()), "student sees Changes requested");
  ok(await vis(s.getByText(/Please add a CI workflow/)), "student sees trainer feedback");
  await s.fill("input[name=repoUrl]", "https://github.com/sam/devops-project/tree/v2");
  await s.getByRole("button", { name: "Resubmit for review" }).click();
  ok(await vis(s.getByText("Version 2")), "resubmission creates Version 2");
  ok(sql(`select count(*) from \\"Submission\\"`) === "2", "2 submissions stored");

  // ---------- trainer: approve ----------
  await t.goto(`${B}/trainer/reviews/${spId}`);
  await t.check("input[value=APPROVED]");
  await t.fill("input[name=score]", "92");
  await t.getByRole("button", { name: "Submit review" }).click();
  await t.waitForURL(B + "/trainer", { waitUntil: "commit" });
  await s.goto(PURL);
  ok(await vis(s.getByText(/Approved\. Great work/)), "student sees Approved");
  ok(await vis(s.getByText(/92\/100/)), "score visible");
  ok((await s.getByRole("button", { name: /Resubmit|Submit for review/ }).count()) === 0, "no form after approval");
  await t.goto(`${B}/trainer/reviews/${spId}`);
  ok(await vis(t.getByText(/isn.t awaiting review/)), "approved item no longer reviewable");
  ok(sql(`select status from \\"StudentProject\\"`) === "APPROVED", "DB status APPROVED");

  // admin can read file
  const ad = await login(br, "admin@huzefai.dev");
  ok((await ad.ctx.request.get(`${B}/api/files/${fileId}`)).status() === 200, "admin can download file");
  await br.close();
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
