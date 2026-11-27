"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { signOut } from "@/auth";
import { str, type ActionResult } from "@/lib/admin";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";
import { clear, hit, LIMITS, peek } from "@/lib/rate-limit";

const anyRole = () => requireRole("ADMIN", "TRAINER", "STUDENT");

export async function setEmailNotifications(fd: FormData): Promise<ActionResult> {
  const user = await anyRole();
  const enabled = fd.get("enabled") === "on";
  await db.user.update({ where: { id: user.id }, data: { emailNotifications: enabled } });
  revalidatePath("/account");
  return { ok: true, message: enabled ? "Email notifications are on." : "Email notifications are off. You'll still see everything in the app." };
}

const newPassword = z.string().min(10, "New password must be at least 10 characters.").max(128, "New password is too long.");

export async function changePassword(fd: FormData): Promise<ActionResult> {
  const user = await anyRole();
  const next = newPassword.safeParse(str(fd, "newPassword"));
  if (!next.success) return { error: next.error.issues[0].message };
  if (next.data !== str(fd, "confirm")) return { error: "The two new passwords don't match." };
  // A hijacked session shouldn't be able to brute-force the current password here.
  const key = `chpw:user:${user.id}`;
  if ((await peek(key, LIMITS.changePasswordFailuresPerUser.limit)).limited) return { error: "Too many incorrect attempts. Try again in about 15 minutes." };
  if (!(await bcrypt.compare(str(fd, "current"), user.passwordHash))) {
    await hit(key, LIMITS.changePasswordFailuresPerUser.windowMs);
    return { error: "Your current password is incorrect." };
  }
  await clear(key);
  if (next.data === str(fd, "current")) return { error: "Choose a password different from the current one." };

  await db.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next.data, 10), passwordChangedAt: new Date() } });
  await db.auditLog.create({ data: { actorId: user.id, action: "user.change_password", entity: "User", entityId: user.id } });
  // The change invalidates every session (including this one), so sign in again with the new password.
  await signOut({ redirectTo: "/login?reason=password" });
  return { ok: true };
}
