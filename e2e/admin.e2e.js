// Browser end-to-end suite. Needs: a running app (E2E_BASE_URL, default http://localhost:3100),
// a freshly seeded dev database (E2E_DATABASE_URL), and `playwright` with Chromium installed.
const DB = process.env.E2E_DATABASE_URL ?? "postgresql://huzefai:huzefai_dev@localhost:5432/huzefai";
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const B = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const sql = (q) => execSync(`psql -At "${DB}" -c "${q.replace(/"/g, '\\"')}"`).toString().trim();
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const vis = async (loc, t = 8000) => { try { await loc.first().waitFor({ timeout: t }); return true; } catch { return false; } };
const cleanup = () => sql(`delete from "User" where email like 'e2e8-%'; delete from "Batch" where name like 'E2E8 %'; delete from "Course" where title like 'E2E8 %'; delete from "AuditLog"; delete from "Notification"`);
const PW = "LongPassw0rd!";

async function login(br, email, pw, home) {
  const ctx = await br.newContext(); const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto(B + "/login");
  await page.fill("input[name=email]", email); await page.fill("input[name=password]", pw);
  await page.click("form button");
  if (home) { await page.waitForURL(B + home, { waitUntil: "commit" }); await page.locator("header").waitFor(); }
  return { ctx, page };
}
async function loginFails(br, email, pw) {
  const { ctx, page } = await login(br, email, pw);
  const failed = await vis(page.locator("form [role=alert]"), 6000);
  await ctx.close();
  return failed;
}

let br;
(async () => {
  cleanup();
  br = await chromium.launch();
  const ad = await login(br, "admin@huzefai.dev", "Password123!", "/admin"); const a = ad.page;

  // ===== overview =====
  ok(await vis(a.getByRole("heading", { name: "Admin overview" })), "admin overview loads");
  ok(/(^|\D)\d+\s*Active students/.test(await a.locator("section[aria-label=Summary]").innerText()), "overview shows stats");

  // ===== users =====
  await a.goto(B + "/admin/users");
  const create = a.locator("section[aria-label='Create user']");
  const mk = async (name, email, role, pw = PW) => {
    await create.locator("input[name=name]").fill(name);
    await create.locator("input[name=email]").fill(email);
    await create.locator("select[name=role]").selectOption(role);
    await create.locator("input[name=password]").fill(pw);
    await create.getByRole("button", { name: "Create user" }).click();
  };
  await mk("E2E8 Trainer", "e2e8-trainer@huzefai.dev", "TRAINER");
  ok(await vis(a.getByText("Created e2e8-trainer@huzefai.dev")), "create trainer");
  await mk("E2E8 Student", "e2e8-student@huzefai.dev", "STUDENT");
  ok(await vis(a.getByText("Created e2e8-student@huzefai.dev")), "create student");
  await mk("Dup", "e2e8-student@huzefai.dev", "STUDENT");
  ok(await vis(a.getByText(/already exists/)), "duplicate email rejected");
  await create.locator("input[name=password]").evaluate((el) => el.removeAttribute("minlength"));
  await mk("Short", "e2e8-short@huzefai.dev", "STUDENT", "short");
  ok(await vis(a.getByText(/at least 10 characters/)), "short password rejected by server");
  ok(sql(`select count(*) from "User" where email='e2e8-short@huzefai.dev'`) === "0", "no user created for short password");
  ok(sql(`select count(*) from "TrainerProfile" tp join "User" u on u.id=tp."userId" where u.email='e2e8-trainer@huzefai.dev'`) === "1", "trainer profile created");

  const tr = await login(br, "e2e8-trainer@huzefai.dev", PW, "/trainer");
  ok(true, "new trainer can sign in -> /trainer");

  // live student session, then suspend
  const st = await login(br, "e2e8-student@huzefai.dev", PW, "/dashboard");
  await a.goto(B + "/admin/users?q=e2e8-student");
  const row = a.locator("li", { hasText: "e2e8-student@huzefai.dev" });
  await row.getByRole("button", { name: "Suspend" }).click();
  ok(await vis(row.getByText("suspended")), "suspend shows suspended badge");
  ok(await loginFails(br, "e2e8-student@huzefai.dev", PW), "suspended user can't sign in");
  await st.page.goto(B + "/dashboard");
  const cut = await st.page.waitForURL(/\/login/, { timeout: 8000 }).then(() => true, () => false);
  ok(cut, "live session of suspended user is cut off (url now " + st.page.url().replace(B, "") + ")");
  ok(!(await st.page.content()).includes("Welcome, E2E8"), "suspended user's dashboard content not shown");
  ok((await st.ctx.request.get(`${B}/api/files/whatever`)).status() === 401, "suspended user file route -> 401");
  await row.getByRole("button", { name: "Reactivate" }).click();
  ok(await vis(row.getByText("active", { exact: true })), "reactivate");
  await login(br, "e2e8-student@huzefai.dev", PW, "/dashboard");
  ok(true, "reactivated user can sign in");

  // reset password
  await row.locator("input[name=password]").fill("AnotherPassw0rd!");
  await row.getByRole("button", { name: "Reset password" }).click();
  ok(await vis(row.getByText("Password updated")), "reset password");
  ok(await loginFails(br, "e2e8-student@huzefai.dev", PW), "old password rejected");
  const st3 = await login(br, "e2e8-student@huzefai.dev", "AnotherPassw0rd!", "/dashboard");
  ok(true, "new password works");

  // admin can't act on self
  await a.goto(B + "/admin/users?q=admin%40huzefai");
  const me = a.locator("li", { hasText: "(you)" });
  ok(await vis(me), "own row shown");
  ok((await me.getByRole("button").count()) === 0, "no suspend/role/reset controls on own row");

  // ===== courses =====
  await a.goto(B + "/admin/courses");
  const newc = a.locator("section[aria-label='New course']");
  await newc.locator("input[name=title]").fill("E2E8 Cloud Basics");
  await newc.locator("textarea[name=summary]").fill("Cloud fundamentals for the e2e test suite.");
  await newc.getByRole("button", { name: "Create course" }).click();
  await a.waitForURL(/\/admin\/courses\/[^/]+$/, { waitUntil: "commit" });
  ok(await vis(a.getByRole("heading", { name: "E2E8 Cloud Basics" })), "course created -> editor");
  const courseId = sql(`select id from "Course" where title='E2E8 Cloud Basics'`);
  ok(sql(`select slug from "Course" where title='E2E8 Cloud Basics'`) === "e2e8-cloud-basics", "slug generated");

  const details = a.locator("section[aria-label='Course details']");
  await details.locator("select[name=status]").selectOption("PUBLISHED");
  await details.getByRole("button", { name: "Save course" }).click();
  ok(await vis(a.getByText("Add at least one lesson before publishing")), "can't publish without lessons");

  await a.getByLabel("New module title").fill("Intro");
  await a.getByRole("button", { name: "Add module" }).click();
  ok(await a.waitForFunction(() => [...document.querySelectorAll("input")].some((i) => i.value === "Intro")).then(() => true, () => false), "module added");
  const addLesson = async (title) => {
    const d = a.locator("details", { hasText: "+ Add lesson" });
    if ((await d.getAttribute("open")) === null) await d.locator("summary").click();
    await d.locator("input[name=title]").fill(title);
    await d.getByRole("button", { name: "Add lesson" }).click();
    return vis(a.locator("li details > summary", { hasText: title }));
  };
  ok(await addLesson("Lesson A"), "lesson A added");
  ok(await addLesson("Lesson B"), "lesson B added");
  const order = async () => (await a.locator("section[aria-label=Curriculum] li details > summary").allInnerTexts()).map((t) => t.match(/Lesson [AB]/)?.[0]).join(",");
  ok((await order()) === "Lesson A,Lesson B", "initial order A,B");
  await a.locator("li details > summary", { hasText: "Lesson B" }).click();
  await a.locator("li details", { hasText: "Lesson B" }).getByRole("button", { name: "↑ Move up" }).click();
  await a.waitForFunction(() => /Lesson B[\s\S]*Lesson A/.test(document.querySelector("section[aria-label=Curriculum]").innerText));
  ok((await order()) === "Lesson B,Lesson A", "move up reorders to B,A");
  ok(sql(`select string_agg(title||':'||position::text, ',' order by position) from "Lesson" l where "moduleId" in (select id from "Module" where "courseId"='${courseId}')`) === "Lesson B:1,Lesson A:2", "positions swapped in DB");

  await details.locator("select[name=status]").selectOption("PUBLISHED");
  await details.getByRole("button", { name: "Save course" }).click();
  ok(await vis(a.getByText("Course saved.")), "publish succeeds once a lesson exists");
  ok(sql(`select status from "Course" where id='${courseId}'`) === "PUBLISHED", "DB status PUBLISHED");

  const pd = a.locator("details", { hasText: "+ Add project" });
  await pd.locator("summary").click();
  await pd.locator("input[name=title]").fill("E2E8 Project");
  await pd.locator("textarea[name=brief]").fill("Build and deploy a small app.");
  await pd.locator("textarea[name=requirements]").fill("Dockerfile\nREADME\n\n");
  await pd.getByRole("button", { name: "Add project" }).click();
  ok(await vis(a.locator("summary", { hasText: "E2E8 Project" })), "project added");
  ok(sql(`select cardinality(requirements) from "Project" where title='E2E8 Project'`) === "2", "requirements parsed one per line (blank lines dropped)");
  const ad2 = a.locator("details", { hasText: "+ Add assignment" });
  await ad2.locator("summary").click();
  await ad2.locator("input[name=title]").fill("E2E8 Quiz");
  await ad2.locator("textarea[name=instructions]").fill("Explain the shared responsibility model.");
  await ad2.locator("input[name=maxScore]").fill("50");
  await ad2.getByRole("button", { name: "Add assignment" }).click();
  ok(await vis(a.locator("summary", { hasText: "E2E8 Quiz" })), "assignment added");

  await a.locator("li details > summary", { hasText: "Lesson A" }).click();
  await a.locator("li details", { hasText: "Lesson A" }).getByRole("button", { name: "Delete lesson" }).click();
  await a.waitForFunction(() => !/Lesson A/.test(document.querySelector("section[aria-label=Curriculum]").innerText));
  ok((await order()) === "Lesson B", "lesson deleted");

  // course with enrollments can't be deleted
  const devId = sql(`select id from "Course" where slug='devops-foundations'`);
  await a.goto(`${B}/admin/courses/${devId}`);
  await a.getByRole("button", { name: "Delete course" }).click();
  ok(await vis(a.getByText(/Archive it instead of deleting/)), "course with batches/enrollments can't be deleted");
  ok(sql(`select count(*) from "Course" where id='${devId}'`) === "1", "course still exists");

  // ===== batches =====
  await a.goto(B + "/admin/batches");
  const nb = a.locator("section[aria-label='New batch']");
  await nb.locator("select[name=courseId]").selectOption({ label: "E2E8 Cloud Basics" });
  await nb.locator("input[name=name]").fill("E2E8 Batch");
  await nb.getByRole("button", { name: "Create batch" }).click();
  await a.waitForURL(/\/admin\/batches\/[^/]+$/, { waitUntil: "commit" });
  ok(await vis(a.getByRole("heading", { name: "E2E8 Batch" })), "batch created");
  const tsec = a.locator("section[aria-label=Trainers]");
  await tsec.locator("select[name=trainerId]").selectOption({ label: "E2E8 Trainer" });
  await tsec.getByRole("button", { name: "Assign trainer" }).click();
  ok(await vis(tsec.getByText("e2e8-trainer@huzefai.dev")), "trainer assigned");
  const ssec = a.locator("section[aria-label=Students]");
  await ssec.locator("select[name=studentId]").selectOption({ label: "E2E8 Student (e2e8-student@huzefai.dev)" });
  await ssec.getByRole("button", { name: "Enroll student" }).click();
  ok(await vis(ssec.getByText("Students (1)")), "student enrolled");
  ok((await ssec.locator("select[name=studentId] option", { hasText: "e2e8-student" }).count()) === 0, "enrolled student no longer offered");

  // student sees the course; trainer sees the batch
  await st3.page.goto(B + "/dashboard");
  ok(await vis(st3.page.getByText("E2E8 Cloud Basics")), "enrolled student sees new course");
  await st3.page.getByRole("link", { name: "Course overview" }).first().click();
  ok(await vis(st3.page.getByText("Lesson B")), "student sees the lesson created in the admin UI");
  ok(await vis(st3.page.getByText("E2E8 Project")) && (await vis(st3.page.getByText("E2E8 Quiz"))), "student sees project + assignment");
  await tr.page.goto(B + "/trainer/batches");
  ok(await vis(tr.page.getByText("E2E8 Batch")), "assigned trainer sees the batch");

  // batch with enrollments can't be deleted
  await a.getByRole("button", { name: "Delete batch" }).click();
  ok(await vis(a.getByText(/has enrollments/)), "batch with enrollments can't be deleted");

  // remove enrollment -> access gone
  await ssec.locator("li", { hasText: "E2E8 Student" }).getByRole("button", { name: "Remove" }).click();
  ok(await vis(ssec.getByText("Students (0)")), "student removed from batch");
  await st3.page.goto(B + "/dashboard");
  ok(await vis(st3.page.getByText(/aren.t enrolled in any course/)), "removed student no longer sees the course");
  await st3.page.goto(B + `/dashboard/courses/e2e8-cloud-basics`);
  ok(await vis(st3.page.getByText(/could not be found/i)), "removed student can't open the course");

  // ===== role boundaries =====
  await tr.page.goto(B + "/admin"); ok(/\/trainer$/.test(tr.page.url()), "trainer redirected away from /admin");
  await st3.page.goto(B + "/admin/users"); ok(/\/dashboard$/.test(st3.page.url()), "student redirected away from /admin/users");
  const anon = await (await br.newContext()).newPage();
  await anon.goto(B + "/admin/courses"); ok(/\/login/.test(anon.url()), "anonymous redirected to login");

  // ===== audit =====
  await a.goto(B + "/admin");
  ok(await vis(a.getByText(/enrollment\.drop/)) && (await vis(a.getByText(/batch\.create/))), "overview audit feed shows the 10 most recent admin actions");
  ok(+sql(`select count(*) from "AuditLog"`) >= 15, "audit rows recorded: " + sql(`select count(*) from "AuditLog"`));
})().catch((e) => { console.error("ERR", e.message.split("\n")[0]); process.exitCode = 1; }).finally(async () => { try { cleanup(); } catch {} try { await br.close(); } catch {} });
