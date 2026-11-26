/**
 * Creates the first administrator. Production has no self-signup and the dev seed
 * (demo accounts with a known password) must never be run there.
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" ADMIN_PASSWORD='at least 10 chars' \
 *     npx tsx scripts/create-admin.ts
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

async function main() {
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
  console.log(`Created admin ${email}. Sign in at /login.`);
}

main()
  .catch((e) => { console.error(`Error: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; })
  .finally(() => db.$disconnect());
