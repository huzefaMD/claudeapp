import { db } from "@/lib/db";
import { appUrl, sendMail } from "@/lib/mail";
import { notificationEmail } from "@/lib/mail-templates";

/**
 * Best-effort email copies of in-app notifications, honouring each user's opt-out. Never throws:
 * a mail outage must not break submitting, reviewing or grading. Callers use `void` (don't await),
 * so requests aren't slowed by SMTP; failures are logged.
 */
export async function emailUsers(userIds: string[], subject: string, message: string, link?: string | null): Promise<void> {
  try {
    if (userIds.length === 0) return;
    const users = await db.user.findMany({
      where: { id: { in: userIds }, status: "ACTIVE", emailNotifications: true },
      select: { email: true, name: true },
    });
    const base = appUrl();
    const linkUrl = link ? base + link : null;
    // Small fixed concurrency: friendly to SMTP providers' connection and rate limits.
    for (let i = 0; i < users.length; i += 5) {
      await Promise.all(
        users.slice(i, i + 5).map(async (u) => {
          try {
            await sendMail(notificationEmail(u.email, u.name, subject, message, linkUrl, `${base}/account`));
          } catch (e) {
            console.error(`[mail] failed to email ${u.email}:`, e instanceof Error ? e.message : e);
          }
        }),
      );
    }
  } catch (e) {
    console.error("[mail] notification emails failed:", e instanceof Error ? e.message : e);
  }
}
