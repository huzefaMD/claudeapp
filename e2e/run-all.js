// Runs every e2e suite in order, prints a summary, resets demo data, exits non-zero on any failure.
const { spawnSync, execSync } = require("child_process");
const path = require("path");

const DB = process.env.E2E_DATABASE_URL ?? "postgresql://huzefai:huzefai_dev@localhost:5432/huzefai";
const suites = ["projects", "assignments", "trainer-dashboard", "admin", "certificates-announcements", "reports", "email", "hardening"];

let failed = 0;
for (const s of suites) {
  const r = spawnSync("node", [path.join(__dirname, `${s}.e2e.js`)], { encoding: "utf8", env: process.env, timeout: 600000 });
  const out = (r.stdout ?? "") + (r.stderr ?? "");
  const pass = (out.match(/^PASS/gm) ?? []).length;
  const bad = out.split("\n").filter((l) => /^(FAIL|ERR)/.test(l));
  console.log(`${bad.length ? "✗" : "✓"} ${s}: ${pass} passed, ${bad.length} failed`);
  bad.forEach((l) => console.log("    " + l));
  failed += bad.length;
}
try {
  execSync(`psql -q "${DB}" -c 'delete from "StudentProject"; delete from "AssignmentSubmission"; delete from "LessonProgress"; delete from "Notification"; delete from "AuditLog"; delete from "Certificate"; delete from "Announcement"; update "Enrollment" set status = $$ACTIVE$$ where status = $$COMPLETED$$'`);
} catch {}
process.exit(failed ? 1 : 0);
