/**
 * Creates an administrator. Production has no self-signup, and the dev seed (demo accounts with a
 * published password) must never run there. Plain JavaScript so it runs inside the production
 * image (no tsx, no shell needed beyond `node`).
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" ADMIN_PASSWORD='at least 10 chars' \
 *     node scripts/create-admin.mjs [--if-no-admin]
 *
 * --if-no-admin: do nothing (exit 0) when an admin already exists. The image's entrypoint uses this
 * to bootstrap the first admin on platforms without a shell; remove ADMIN_PASSWORD afterwards.
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();
const ifNoAdmin = process.argv.includes("--if-no-admin");

async function main() {
  if (ifNoAdmin && (await db.user.count({ where: { role: "ADMIN" } })) > 0) {
    console.log("An admin already exists; skipping bootstrap.");
    return;
  }
  const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const name = (process.env.ADMIN_NAME ?? "Administrator").trim();
  const password = process.env.ADMIN_PASSWORD ?? "";

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Set ADMIN_EMAIL to a valid email address.");
  if (password.length < 10) throw new Error("ADMIN_PASSWORD must be at least 10 characters.");
  if (await db.user.findUnique({ where: { email } })) throw new Error(`A user with ${email} already exists.`);

  const user = await db.user.create({
    data: { email, name, role: "ADMIN", passwordHash: await bcrypt.hash(password, 10) },
  });
  await db.auditLog.create({ data: { action: "user.create", entity: "User", entityId: user.id, meta: { email, role: "ADMIN", via: "scripts/create-admin" } } });
  console.log(`Created admin ${email}. Sign in at /login.${ifNoAdmin ? " Remove ADMIN_PASSWORD from the environment now." : ""}`);
}

main()
  .catch((e) => { console.error(`Error: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; })
  .finally(() => db.$disconnect());
