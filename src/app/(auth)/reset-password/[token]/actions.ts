"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { clear } from "@/lib/rate-limit";
import { hashToken } from "@/lib/password-reset";

export type ResetState = { error?: string } | undefined;

const passwordSchema = z.string().min(10, "Password must be at least 10 characters.").max(128, "Password is too long.");

export async function resetPassword(token: string, _prev: ResetState, formData: FormData): Promise<ResetState> {
  const pw = passwordSchema.safeParse(String(formData.get("password") ?? ""));
  if (!pw.success) return { error: pw.error.issues[0].message };
  if (pw.data !== String(formData.get("confirm") ?? "")) return { error: "The two passwords don't match." };

  const tokenHash = hashToken(token);
  const now = new Date();
  const passwordHash = await bcrypt.hash(pw.data, 10);

  const reset = await db.$transaction(async (tx) => {
    // Claim atomically: concurrent submissions of the same link can't both succeed.
    const claimed = await tx.passwordResetToken.updateMany({ where: { tokenHash, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
    if (claimed.count !== 1) return null;
    const row = await tx.passwordResetToken.findUnique({ where: { tokenHash }, include: { user: true } });
    if (!row || row.user.status !== "ACTIVE") return null;
    await tx.user.update({ where: { id: row.userId }, data: { passwordHash, passwordChangedAt: now } }); // also ends existing sessions
    await tx.passwordResetToken.deleteMany({ where: { userId: row.userId, usedAt: null } });
    await tx.auditLog.create({ data: { actorId: row.userId, action: "user.password_reset", entity: "User", entityId: row.userId, meta: { via: "email link" } } });
    return { id: row.userId, email: row.user.email };
  });

  if (!reset) return { error: "This link is invalid or has expired. Request a new one." };
  await clear(`login:email:${reset.email.toLowerCase()}`); // proving mailbox ownership lifts a lockout someone else may have caused
  redirect("/login?reason=reset");
}
