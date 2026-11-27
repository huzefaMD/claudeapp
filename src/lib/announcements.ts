import { db } from "@/lib/db";
import { emailUsers } from "@/lib/notify";

/** Create an announcement and fan out one notification per recipient. batchId null = all active students. */
export async function publishAnnouncement(input: { authorId: string; batchId: string | null; title: string; body: string }) {
  const { authorId, batchId, title, body } = input;
  const recipients = batchId
    ? await db.user.findMany({
        where: { role: "STUDENT", status: "ACTIVE", enrollments: { some: { batchId, status: { not: "DROPPED" } } } },
        select: { id: true },
      })
    : await db.user.findMany({ where: { role: "STUDENT", status: "ACTIVE" }, select: { id: true } });

  const result = await db.$transaction(async (tx) => {
    const a = await tx.announcement.create({ data: { authorId, batchId, title, body } });
    if (recipients.length > 0) {
      await tx.notification.createMany({
        data: recipients.map((r) => ({ userId: r.id, type: "ANNOUNCEMENT" as const, message: `Announcement: ${title}`, link: "/dashboard/announcements" })),
      });
    }
    return { announcement: a, recipientCount: recipients.length };
  });
  const preview = body.length > 500 ? body.slice(0, 500) + "…" : body;
  void emailUsers(recipients.map((r) => r.id), `New announcement: ${title}`, preview, "/dashboard/announcements");
  return result;
}
