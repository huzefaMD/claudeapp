"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, str, type ActionResult } from "@/lib/admin";
import { publishAnnouncement } from "@/lib/announcements";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";

const schema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters.").max(120),
  body: z.string().trim().min(5, "Write a message (at least 5 characters).").max(5000),
});

export async function postAnnouncement(fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = schema.safeParse({ title: str(fd, "title"), body: str(fd, "body") });
  if (!p.success) return { error: p.error.issues[0].message };

  const scope = str(fd, "batchId"); // "" = everyone
  if (scope && !(await db.batch.findUnique({ where: { id: scope }, select: { id: true } }))) return { error: "Batch not found." };

  const { announcement, recipientCount } = await publishAnnouncement({ authorId: admin.id, batchId: scope || null, ...p.data });
  await audit(admin.id, "announcement.create", "Announcement", announcement.id, { batchId: scope || null, recipients: recipientCount });
  revalidatePath("/admin", "layout");
  revalidatePath("/dashboard", "layout");
  revalidatePath("/trainer", "layout");
  return { ok: true, message: `Sent to ${recipientCount} student${recipientCount === 1 ? "" : "s"}.` };
}

export async function deleteAnnouncement(id: string, _fd?: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  await db.announcement.deleteMany({ where: { id } });
  await audit(admin.id, "announcement.delete", "Announcement", id);
  revalidatePath("/admin", "layout");
  revalidatePath("/dashboard", "layout");
  revalidatePath("/trainer", "layout");
  return { ok: true };
}
