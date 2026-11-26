"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { str, type ActionResult } from "@/lib/admin";
import { publishAnnouncement } from "@/lib/announcements";
import { db } from "@/lib/db";
import { requireRole, trainerBatchIds } from "@/lib/guards";

const schema = z.object({
  batchId: z.string().min(1, "Choose a batch."),
  title: z.string().trim().min(3, "Title must be at least 3 characters.").max(120),
  body: z.string().trim().min(5, "Write a message (at least 5 characters).").max(5000),
});

export async function postAnnouncement(fd: FormData): Promise<ActionResult> {
  const trainer = await requireRole("TRAINER");
  const p = schema.safeParse({ batchId: str(fd, "batchId"), title: str(fd, "title"), body: str(fd, "body") });
  if (!p.success) return { error: p.error.issues[0].message };
  // Trainers may only address batches they're assigned to.
  if (!(await trainerBatchIds(trainer.id)).includes(p.data.batchId)) return { error: "You aren't assigned to that batch." };

  const { recipientCount } = await publishAnnouncement({ authorId: trainer.id, ...p.data });
  revalidatePath("/trainer", "layout");
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: `Sent to ${recipientCount} student${recipientCount === 1 ? "" : "s"}.` };
}

export async function deleteMyAnnouncement(id: string, _fd?: FormData): Promise<ActionResult> {
  const trainer = await requireRole("TRAINER");
  const res = await db.announcement.deleteMany({ where: { id, authorId: trainer.id } });
  if (res.count !== 1) return { error: "You can only delete your own announcements." };
  revalidatePath("/trainer", "layout");
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}
