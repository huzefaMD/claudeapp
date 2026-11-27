import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { HOME_BY_ROLE } from "@/lib/roles";

/** Require a signed-in, active user with one of the given roles. Use in every server page/action. */
export async function requireRole(...roles: Role[]) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!roles.includes(session.user.role)) redirect(HOME_BY_ROLE[session.user.role]);
  const user = await db.user.findUnique({ where: { id: session.user.id } });
  if (!user || user.status !== "ACTIVE") redirect("/api/session-ended");
  // Password changed/reset after this session was issued: end it (stateless JWTs can't be revoked otherwise).
  if ((session.user.pwv ?? 0) !== (user.passwordChangedAt?.getTime() ?? 0)) redirect("/api/session-ended?reason=password");
  return user;
}

/** Batch ids a trainer is assigned to. Trainer data access must be scoped by these. */
export async function trainerBatchIds(trainerId: string) {
  const rows = await db.batchTrainer.findMany({ where: { trainerId }, select: { batchId: true } });
  return rows.map((r) => r.batchId);
}

/** For route handlers / actions that can't redirect: the signed-in user only if still ACTIVE in the DB. */
export async function getActiveUser() {
  const session = await auth();
  if (!session?.user) return null;
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, status: true, passwordChangedAt: true },
  });
  if (!user || user.status !== "ACTIVE") return null;
  if ((session.user.pwv ?? 0) !== (user.passwordChangedAt?.getTime() ?? 0)) return null;
  return user;
}
