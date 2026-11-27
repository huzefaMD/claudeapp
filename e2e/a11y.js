// Accessibility audit (axe-core, WCAG 2.0/2.1 A+AA + best practices) over every main screen per role.
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const B = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const DB = process.env.E2E_DATABASE_URL ?? "postgresql://huzefai:huzefai_dev@localhost:5432/huzefai";
const sql = (q) => execSync(`psql -At "${DB}" -c "${q}"`).toString().trim();
const AXE = require.resolve("axe-core/axe.min.js");
(async () => {
  const course = sql(`select id from \\"Course\\" limit 1`), batch = sql(`select id from \\"Batch\\" limit 1`);
  const lesson = sql(`select id from \\"Lesson\\" limit 1`), project = sql(`select id from \\"Project\\" limit 1`), assignment = sql(`select id from \\"Assignment\\" limit 1`);
  const plan = {
    anon: ["/", "/login", "/forgot-password", "/reset-password/not-a-real-token"],
    "student@huzefai.dev": ["/dashboard", "/dashboard/courses/devops-foundations", `/dashboard/courses/devops-foundations/lessons/${lesson}`, `/dashboard/courses/devops-foundations/projects/${project}`, `/dashboard/courses/devops-foundations/assignments/${assignment}`, "/dashboard/announcements", "/dashboard/certificates", "/account"],
    "trainer@huzefai.dev": ["/trainer", "/trainer/batches", `/trainer/batches/${batch}`, "/trainer/reviews", "/trainer/assignments", "/trainer/announcements", "/account"],
    "admin@huzefai.dev": ["/admin", "/admin/users", "/admin/courses", `/admin/courses/${course}`, "/admin/batches", `/admin/batches/${batch}`, "/admin/announcements", "/admin/certificates", "/admin/reports", "/account"],
  };
  const br = await chromium.launch();
  const agg = new Map();
  for (const [who, paths] of Object.entries(plan)) {
    const ctx = await br.newContext(); const page = await ctx.newPage();
    if (who !== "anon") {
      await page.goto(B + "/login");
      await page.fill("input[name=email]", who); await page.fill("input[name=password]", "Password123!");
      await page.click("form button");
      await page.waitForURL(B + (who.startsWith("admin") ? "/admin" : who.startsWith("trainer") ? "/trainer" : "/dashboard"), { waitUntil: "commit" });
      await page.locator("header").waitFor();
    }
    for (const p of paths) {
      await page.goto(B + p); await page.waitForLoadState("networkidle").catch(() => {});
      await page.addScriptTag({ path: AXE });
      const res = await page.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] }));
      for (const v of res.violations) {
        const key = `${v.id}|${v.impact}`;
        const e = agg.get(key) ?? { id: v.id, impact: v.impact, help: v.help, pages: new Set(), sample: v.nodes[0].html.slice(0, 140), n: 0 };
        e.pages.add(p.replace(/[a-z0-9]{20,}/g, ":id")); e.n += v.nodes.length; agg.set(key, e);
      }
      console.log(`${res.violations.length === 0 ? "clean " : "ISSUES"} ${who.split("@")[0]} ${p.replace(/[a-z0-9]{20,}/g, ":id")}`);
    }
    await ctx.close();
  }
  console.log("\n=== distinct violations ===");
  for (const e of agg.values()) console.log(`[${e.impact}] ${e.id}: ${e.help}\n   nodes=${e.n} pages=${[...e.pages].join(", ")}\n   e.g. ${e.sample}`);
  if (agg.size === 0) console.log("none");
  await br.close();
})();
