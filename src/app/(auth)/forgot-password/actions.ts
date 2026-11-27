"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { appUrl, sendMail } from "@/lib/mail";
import { passwordResetEmail } from "@/lib/mail-templates";
import { clientIp, hitAndCheck, LIMITS } from "@/lib/rate-limit";
import { hashToken, RESET_COOLDOWN_MS, RESET_TTL_MS } from "@/lib/password-reset";

export type ResetRequestState = { error?: string; sent?: boolean; email?: string } | undefined;

/**
 * Always answers "sent" for any well-formed address, so the form can't be used to discover which
 * emails have accounts. The email itself is sent without waiting, so response time doesn't leak it either.
 */
export async function requestPasswordReset(_prev: ResetRequestState, formData: FormData): Promise<ResetRequestState> {
  const parsed = z.string().trim().toLowerCase().email().safeParse(String(formData.get("email") ?? ""));
  if (!parsed.success) return { error: "Enter a valid email address.", email: String(formData.get("email") ?? "") };
  const email = parsed.data;

  try {
    // Per-IP cap on reset requests. When over it we silently skip sending and give the same answer,
    // so the limit can't be used to tell real accounts from fake ones.
    const ip = clientIp(await headers());
    const over = ip ? (await hitAndCheck(`forgot:ip:${ip}`, LIMITS.forgotPerIp.limit, LIMITS.forgotPerIp.windowMs)).limited : false;
    const user = over ? null : await db.user.findUnique({ where: { email } });
    if (user && user.status === "ACTIVE") {
      const recent = await db.passwordResetToken.findFirst({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - RESET_COOLDOWN_MS) } } });
      if (!recent) {
        const token = randomBytes(32).toString("base64url");
        const link = `${appUrl()}/reset-password/${token}`; // throws first if APP_URL is missing in smtp mode
        await db.$transaction([
          db.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }), // only the newest link works
          db.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) } }),
        ]);
        void sendMail(passwordResetEmail(user.email, user.name, link)).catch((e) =>
          console.error("[mail] password reset email failed:", e instanceof Error ? e.message : e),
        );
      }
    }
  } catch (e) {
    // Misconfiguration or a DB hiccup must not reveal whether the account exists.
    console.error("[auth] password reset request failed:", e instanceof Error ? e.message : e);
  }
  return { sent: true, email };
}
