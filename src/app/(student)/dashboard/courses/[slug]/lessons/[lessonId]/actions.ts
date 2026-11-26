"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { issueCertificateIfEligible } from "@/lib/certificates";
import { requireRole } from "@/lib/guards";

export async function setLessonComplete(lessonId: string, complete: boolean): Promise<void> {
  const user = await requireRole("STUDENT");
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    select: { module: { select: { courseId: true } } },
  });
  if (!lesson) return;

  // Students may only record progress in courses they're enrolled in.
  const enrollment = await db.enrollment.findUnique({
    where: { studentId_courseId: { studentId: user.id, courseId: lesson.module.courseId } },
  });
  if (!enrollment || enrollment.status === "DROPPED") return;

  const completedAt = complete ? new Date() : null;
  await db.lessonProgress.upsert({
    where: { studentId_lessonId: { studentId: user.id, lessonId } },
    update: { completedAt },
    create: { studentId: user.id, lessonId, completedAt },
  });
  if (complete) await issueCertificateIfEligible(user.id, lesson.module.courseId);
  revalidatePath("/dashboard", "layout");
}
