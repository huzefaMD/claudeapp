// Security hardening e2e. Self-contained: starts its own app (needs a prior `npm run build`) with
// TRUST_PROXY=true so per-IP limits can be exercised via X-Forwarded-For. Needs `psql`, `playwright`,
// and a freshly seeded dev database (E2E_DATABASE_URL).
const DB = process.env.E2E_DATABASE_URL ?? "postgresql://huzefai:huzefai_dev@localhost:5432/huzefai";
const { chromium, request } = require("playwright");
const { execFileSync, spawn } = require("child_process");
const { createHash, randomUUID } = require("crypto");
const fs = require("fs");

const PORT = 3103, B = `http://localhost:${PORT}`;
// execFileSync (no shell): bcrypt hashes contain $2b$10$..., which a shell would expand and corrupt.
const sql = (q) => execFileSync("psql", ["-At", DB, "-c", q]).toString().trim();
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vis = async (loc, t = 8000) => { try { await loc.first().waitFor({ timeout: t }); return true; } catch { return false; } };
const PW = "Password123!";

let app, br;
const startApp = async () => {
  app = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, TRUST_PROXY: "true" } });
  app.log = ""; app.stdout.on("data", (d) => (app.log += d)); app.stderr.on("data", (d) => (app.log += d));
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + "/login")).ok) return; } catch {} await sleep(500); }
  throw new Error("app did not start:\n" + app.log);
};

/** Log in by POSTing straight to Auth.js (bypassing our form), exactly as an attacker's script would. */
async function postLogin(api, email, password, ip) {
  const csrf = (await (await api.get(B + "/api/auth/csrf")).json()).csrfToken;
  const r = await api.post(B + "/api/auth/callback/credentials", { form: { csrfToken: csrf, email, password }, headers: ip ? { "x-forwarded-for": ip } : {}, maxRedirects: 0 });
  const loc = r.headers()["location"] ?? "";
  return { status: r.status(), code: (loc.match(/[?&]code=([a-z_]+)/) ?? [])[1] ?? (/error/.test(loc) ? "error" : "ok") };
}
async function formLogin(email, password, ip) {
  const ctx = await br.newContext({ extraHTTPHeaders: ip ? { "x-forwarded-for": ip } : {} }); const page = await ctx.newPage();
  await page.goto(B + "/login"); await page.fill("input[name=email]", email); await page.fill("input[name=password]", password); await page.click("form button");
  return { ctx, page };
}
const snap = {}; for (const e of ["student@huzefai.dev", "student2@huzefai.dev", "trainer2@huzefai.dev"]) snap[e] = sql(`select "passwordHash" from "User" where email='${e}'`);
const cleanup = () => {
  for (const [e, h] of Object.entries(snap)) sql(`update "User" set "passwordHash"='${h}', "passwordChangedAt"=null, status='ACTIVE' where email='${e}'`);
  sql(`delete from "RateLimit"; delete from "PasswordResetToken"; delete from "StudentProject"; delete from "AuditLog"; delete from "Notification"`);
};

(async () => {
  cleanup(); fs.mkdirSync("storage", { recursive: true });
  await startApp(); br = await chromium.launch();

  // =============== A. headers & CSP ===============
  const api = await request.newContext();
  const r1 = await api.get(B + "/login"), r2 = await api.get(B + "/login");
  const H = r1.headers();
  ok(H["x-content-type-options"] === "nosniff", "X-Content-Type-Options: nosniff");
  ok(H["x-frame-options"] === "DENY", "X-Frame-Options: DENY");
  ok(H["referrer-policy"] === "strict-origin-when-cross-origin", "Referrer-Policy");
  ok(/camera=\(\)/.test(H["permissions-policy"] ?? "") && /microphone=\(\)/.test(H["permissions-policy"] ?? ""), "Permissions-Policy denies camera/microphone");
  ok(H["cross-origin-opener-policy"] === "same-origin", "Cross-Origin-Opener-Policy");
  ok(/max-age=31536000/.test(H["strict-transport-security"] ?? ""), "HSTS in production");
  ok(!("x-powered-by" in H), "X-Powered-By is not advertised");
  const csp1 = H["content-security-policy"] ?? "", csp2 = r2.headers()["content-security-policy"] ?? "";
  const n1 = (csp1.match(/'nonce-([^']+)'/) ?? [])[1], n2 = (csp2.match(/'nonce-([^']+)'/) ?? [])[1];
  ok(n1 && n2 && n1 !== n2, "CSP nonce present and different on every request");
  ok(/frame-ancestors 'none'/.test(csp1) && /object-src 'none'/.test(csp1) && /base-uri 'self'/.test(csp1) && /form-action 'self'/.test(csp1), "CSP: no framing, no plugins, locked base-uri and form-action");
  ok(!/script-src[^;]*'unsafe-(inline|eval)'/.test(csp1), "CSP: scripts allow neither unsafe-inline nor unsafe-eval");
  const body = await r1.text();
  ok(body.includes(`nonce="${n1}"`) && !/<script(?![^>]*nonce)[^>]*>[^<]/.test(body.replace(/<script[^>]*src=[^>]*><\/script>/g, "")), "server-rendered inline scripts carry this request's nonce");
  const anon = await api.get(B + "/api/files/nope");
  ok(anon.status() === 401 && anon.headers()["x-content-type-options"] === "nosniff", "API routes also get security headers");

  // CSP actually blocks injected script, framing is refused, and the app still works under it
  const page = await (await br.newContext()).newPage();
  const consoleMsgs = []; page.on("console", (m) => consoleMsgs.push(m.text()));
  await page.goto(B + "/login"); await page.waitForLoadState("networkidle");
  await page.evaluate(() => { document.body.insertAdjacentHTML("beforeend", '<img src="x" onerror="window.__pwned=1">'); });
  await sleep(500);
  ok((await page.evaluate(() => window.__pwned)) === undefined && consoleMsgs.some((t) => /Content Security Policy/i.test(t)), "injected inline event handler is blocked by CSP (and reported)");
  const framer = await (await br.newContext()).newPage(); const fmsgs = []; framer.on("console", (m) => fmsgs.push(m.text()));
  await framer.setContent(`<iframe src="${B}/login"></iframe>`); await sleep(1500);
  const inner = framer.frames().find((f) => f !== framer.mainFrame());
  ok(inner && inner.url().startsWith("chrome-error:") && fmsgs.some((t) => /Framing .* violates .*frame-ancestors/i.test(t)), "the site can't be framed (clickjacking): the iframe never loads our page");

  // no CSP violations anywhere in the app, for any role
  const ids = { course: sql(`select id from "Course" limit 1`), batch: sql(`select id from "Batch" limit 1`), lesson: sql(`select id from "Lesson" limit 1`), project: sql(`select id from "Project" limit 1`), assignment: sql(`select id from "Assignment" limit 1`) };
  const tour = {
    "student@huzefai.dev": ["/dashboard", "/dashboard/courses/devops-foundations", `/dashboard/courses/devops-foundations/lessons/${ids.lesson}`, `/dashboard/courses/devops-foundations/projects/${ids.project}`, `/dashboard/courses/devops-foundations/assignments/${ids.assignment}`, "/dashboard/announcements", "/dashboard/certificates", "/account"],
    "trainer@huzefai.dev": ["/trainer", "/trainer/batches", `/trainer/batches/${ids.batch}`, "/trainer/reviews", "/trainer/assignments", "/trainer/announcements"],
    "admin@huzefai.dev": ["/admin", "/admin/users", "/admin/courses", `/admin/courses/${ids.course}`, "/admin/batches", `/admin/batches/${ids.batch}`, "/admin/announcements", "/admin/certificates", "/admin/reports"],
  };
  let visited = 0; const violations = [];
  for (const [email, paths] of Object.entries(tour)) {
    const { ctx, page: p } = await formLogin(email, PW); p.on("console", (m) => /Content Security Policy|Refused to/i.test(m.text()) && violations.push(m.text().slice(0, 120)));
    await p.waitForURL(/\/(dashboard|trainer|admin)$/, { waitUntil: "commit" }); await p.locator("header").waitFor();
    for (const path of paths) { await p.goto(B + path); await p.waitForLoadState("networkidle").catch(() => {}); visited++; }
    await ctx.close();
  }
  ok(violations.length === 0 && visited === 23, `no CSP violations across ${visited} pages as student, trainer and admin` + (violations.length ? ": " + violations[0] : ""));

  // downloads: nosniff + sandboxed CSP
  const sam = sql(`select id from "User" where email='student@huzefai.dev'`), key = randomUUID();
  fs.writeFileSync(`storage/${key}`, "<html><script>alert(1)</script></html>");
  sql(`insert into "StudentProject"(id,"studentId","projectId",status,"updatedAt") values ('hd-sp','${sam}','${ids.project}','SUBMITTED',now()); insert into "Submission"(id,"studentProjectId",version,"submittedAt") values ('hd-sub','hd-sp',1,now()); insert into "SubmissionFile"(id,"submissionId","fileName","storageKey","mimeType","sizeBytes") values ('hd-f','hd-sub','x.txt','${key}','text/plain',40)`);
  { const { ctx } = await formLogin("student@huzefai.dev", PW); const p = await ctx.newPage(); await p.waitForTimeout(1500);
    const d = await ctx.request.get(`${B}/api/files/hd-f`); const dh = d.headers();
    ok(d.status() === 200 && /attachment/.test(dh["content-disposition"]) && dh["x-content-type-options"] === "nosniff" && /sandbox/.test(dh["content-security-policy"] ?? "") && /default-src 'none'/.test(dh["content-security-policy"] ?? ""), "downloads: attachment + nosniff + sandboxed CSP, even for HTML-looking content"); await ctx.close(); }

  // =============== B. login rate limiting ===============
  const V = "student2@huzefai.dev";
  const att = await request.newContext(); const codes = [];
  for (let i = 0; i < 8; i++) codes.push((await postLogin(att, V, "wrong-password-" + i, "10.0.0.1")).code);
  ok(codes.every((c) => c === "credentials"), "8 wrong passwords via direct POST: ordinary failures");
  const locked = await postLogin(att, V, PW, "10.0.0.1");
  ok(locked.code === "rate_limited", "9th attempt with the CORRECT password is refused (account throttled)");
  ok((await postLogin(await request.newContext(), V, PW, "10.9.9.9")).code === "rate_limited", "…and a different IP can't bypass the per-account lock");
  const f = await formLogin(V, PW, "10.0.0.5");
  ok(await vis(f.page.getByText(/Too many failed attempts/)), "the sign-in form tells a locked-out user what happened");
  await f.ctx.close();
  ok((await postLogin(await request.newContext(), "trainer2@huzefai.dev", PW, "10.0.0.7")).code === "ok", "other accounts are unaffected");
  ok(sql(`select count from "RateLimit" where key='login:email:${V}'`) === "8", "only failures are counted (8 rows of evidence, not 9)");

  sql(`update "RateLimit" set "resetAt" = now() - interval '1 second' where key='login:email:${V}'`);
  ok((await postLogin(await request.newContext(), V, PW, "10.0.0.2")).code === "ok", "the lock expires with its window");
  ok(sql(`select count(*) from "RateLimit" where key='login:email:${V}'`) === "0", "a successful login clears the failure counter");

  // successes never count; failures before a success are forgiven
  const s = await request.newContext(); let okAll = true;
  for (let i = 0; i < 4; i++) okAll &&= (await postLogin(s, "student@huzefai.dev", PW, "10.1.0." + i)).code === "ok";
  ok(okAll, "repeated successful logins are never throttled");
  for (let i = 0; i < 5; i++) await postLogin(s, "student@huzefai.dev", "nope" + i, "10.1.1.1");
  await postLogin(s, "student@huzefai.dev", PW, "10.1.1.1");
  for (let i = 0; i < 5; i++) await postLogin(s, "student@huzefai.dev", "nope" + i, "10.1.1.1");
  ok((await postLogin(s, "student@huzefai.dev", PW, "10.1.1.1")).code === "ok", "5 failures + success + 5 failures is not a lockout (success reset the count)");
  sql(`delete from "RateLimit"`);

  // rotating X-Forwarded-For doesn't dodge the per-account limit
  const rot = await request.newContext(); const rc = [];
  for (let i = 0; i < 9; i++) rc.push((await postLogin(rot, "student@huzefai.dev", "guess" + i, `10.2.${i}.1`)).code);
  ok(rc.slice(0, 8).every((c) => c === "credentials") && rc[8] === "rate_limited", "8 guesses from 8 different IPs still trip the per-account lock");
  sql(`delete from "RateLimit"`);

  // per-IP limit: one IP spraying many accounts
  const spray = await request.newContext();
  for (let i = 0; i < 30; i++) await postLogin(spray, `nobody${i}@example.com`, "x", "10.3.3.3");
  ok((await postLogin(spray, "trainer@huzefai.dev", PW, "10.3.3.3")).code === "rate_limited", "an IP with 30 failures is throttled, even for a valid login");
  ok((await postLogin(await request.newContext(), "trainer@huzefai.dev", PW, "10.3.3.4")).code === "ok", "…while other IPs are unaffected");
  sql(`delete from "RateLimit"`);

  // unknown vs known account look identical to the caller
  const a1 = await postLogin(await request.newContext(), "ghost@example.com", "x"), a2 = await postLogin(await request.newContext(), "student@huzefai.dev", "x");
  ok(a1.code === a2.code && a1.status === a2.status, "unknown and known accounts get an identical failure response");
  sql(`delete from "RateLimit"`);

  // password reset lifts a lockout (otherwise an attacker could lock a victim out for good)
  const lk = await request.newContext(); for (let i = 0; i < 8; i++) await postLogin(lk, V, "bad" + i, "10.4.0.1");
  ok((await postLogin(lk, V, PW, "10.4.0.1")).code === "rate_limited", "setup: account is locked");
  const token = "hardening-test-token-" + randomUUID(), uid = sql(`select id from "User" where email='${V}'`);
  sql(`insert into "PasswordResetToken"(id,"userId","tokenHash","expiresAt") values ('hd-tok','${uid}','${createHash("sha256").update(token).digest("hex")}', now() + interval '1 hour')`);
  const rp = await (await br.newContext()).newPage(); await rp.goto(`${B}/reset-password/${token}`);
  await rp.fill("input[name=password]", "RecoveredPass12!"); await rp.fill("input[name=confirm]", "RecoveredPass12!"); await rp.getByRole("button", { name: "Update password" }).click();
  await rp.waitForURL(/reason=reset/);
  ok((await postLogin(await request.newContext(), V, "RecoveredPass12!", "10.4.0.2")).code === "ok", "resetting the password via email lifts the lockout and the new password works");
  sql(`delete from "RateLimit"`);

  // =============== C. other throttles ===============
  // forgot-password: per-IP cap, identical response
  sql(`delete from "PasswordResetToken"`);
  const fp = await (await br.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.5.5.5" } })).newPage();
  const ask = async (email) => { await fp.goto(B + "/forgot-password"); await fp.fill("input[name=email]", email); await fp.getByRole("button", { name: "Send reset link" }).click(); return vis(fp.getByText(/If an account exists for/)); };
  let allGeneric = true;
  for (let i = 0; i < 10; i++) allGeneric &&= await ask(`nobody${i}@example.com`);
  const over = await ask("student@huzefai.dev");
  ok(allGeneric && over && sql(`select count(*) from "PasswordResetToken"`) === "0", "over the per-IP cap a real account still gets the same page, but no reset token is created");
  const fp2 = await (await br.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.5.5.6" } })).newPage();
  await fp2.goto(B + "/forgot-password"); await fp2.fill("input[name=email]", "student@huzefai.dev"); await fp2.getByRole("button", { name: "Send reset link" }).click(); await fp2.getByText(/If an account exists for/).waitFor();
  ok(sql(`select count(*) from "PasswordResetToken"`) === "1", "another IP is unaffected");

  // change-password: wrong current password is throttled
  const { ctx: cctx, page: cp } = await formLogin("trainer2@huzefai.dev", PW, "10.6.0.1"); await cp.waitForURL(B + "/trainer", { waitUntil: "commit" });
  await cp.goto(B + "/account"); const sec = cp.locator("section[aria-label='Change password']");
  const tryChange = async (cur) => { await sec.locator("input[name=current]").fill(cur); await sec.locator("input[name=newPassword]").fill("BrandNewPass123!"); await sec.locator("input[name=confirm]").fill("BrandNewPass123!"); await sec.getByRole("button", { name: "Change password" }).click(); };
  for (let i = 0; i < 5; i++) { await tryChange("wrong" + i); await cp.getByText("Your current password is incorrect.").waitFor(); await cp.waitForTimeout(100); }
  await tryChange(PW); ok(await vis(cp.getByText(/Too many incorrect attempts/)), "change-password: after 5 wrong current passwords even the right one is refused for a while");
  ok(sql(`select count(*) from "User" where email='trainer2@huzefai.dev' and "passwordChangedAt" is not null`) === "0", "…and the password was not changed");
  await cctx.close();

  // certificate verification: per-IP cap
  const ver = await request.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.7.7.7" } }); let statuses = [];
  for (let i = 0; i < 60; i++) statuses.push((await ver.get(B + "/verify/HZ-AAAA-AAAA-AAAA")).status());
  ok(sql(`select count from "RateLimit" where key='verify:ip:10.7.7.7'`) === "60", "the counter advances exactly once per request (60 requests -> 60)");
  const r61 = await ver.get(B + "/verify/HZ-AAAA-AAAA-AAAA");
  ok(statuses.every((s) => s === 404 || s === 200) && r61.status() === 429 && Number(r61.headers()["retry-after"]) > 0, "verify: 60 lookups/min per IP, the 61st gets HTTP 429 with Retry-After");
  ok((await (await request.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.7.7.8" } })).get(B + "/verify/HZ-AAAA-AAAA-AAAA")).status() !== 429, "…other IPs unaffected");
})().catch((e) => { console.error("ERR", e.message.split("\n").slice(0, 3).join(" | ")); process.exitCode = 1; }).finally(async () => {
  try { await br?.close(); } catch {}
  try { app?.kill(); } catch {}
  try { cleanup(); } catch {}
  try { fs.rmSync("storage", { recursive: true, force: true }); } catch {}
  process.exit(process.exitCode ?? 0);
});
