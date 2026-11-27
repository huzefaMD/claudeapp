"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";
import { emailUsers } from "@/lib/notify";
import { trainerCanReview } from "@/lib/trainer";

export type GradeState = { error?: string; values?: { score: string; feedback: string } } | undefined;

const schema = z.object({
  submissionId: z.string().min(1),
  version: z.coerce.number().int().positive(), // submittedAt in ms: the version the trainer actually read
  score: z.coerce.number().int().min(0),
  feedback: z.string().trim().max(5000),
});

export async function submitGrade(_prev: GradeState, formData: FormData): Promise<GradeState> {
  const values = { score: String(formData.get("score") ?? ""), feedback: String(formData.get("feedback") ?? "") };
  const fail = (error: string): GradeState => ({ error, values });
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success || values.score.trim() === "") return fail("Enter a whole-number score.");
  const { submissionId, version, score, feedback } = parsed.data;

  const trainer = await requireRole("TRAINER");
  const sub = await db.assignmentSubmission.findUnique({
    where: { id: submissionId },
    include: { assignment: { include: { course: { select: { slug: true } } } } },
  });
  if (!sub || !(await trainerCanReview(trainer.id, sub.studentId, sub.assignment.courseId))) {
    return fail("You can't grade this submission.");
  }
  if (score > sub.assignment.maxScore) return fail(`Score can't exceed ${sub.assignment.maxScore}.`);

  // Only grade the exact version the trainer read; if the student edited meanwhile, refuse.
  const res = await db.assignmentSubmission.updateMany({
    where: { id: sub.id, submittedAt: new Date(version) },
    data: { score, feedback: feedback || null, gradedAt: new Date() },
  });
  if (res.count !== 1) return fail("The student updated their answer while you were reviewing. Reload to see the latest version.");

  await db.notification.create({
    data: {
      userId: sub.studentId,
      type: "ASSIGNMENT",
      message: `"${sub.assignment.title}" graded: ${score}/${sub.assignment.maxScore}`,
      link: `/dashboard/courses/${sub.assignment.course.slug}/assignments/${sub.assignmentId}`,
    },
  });
  void emailUsers(
    [sub.studentId],
    `"${sub.assignment.title}" graded: ${score}/${sub.assignment.maxScore}`,
    `${trainer.name} graded your assignment: ${score}/${sub.assignment.maxScore}.${feedback ? `\n\nFeedback:\n${feedback}` : ""}`,
    `/dashboard/courses/${sub.assignment.course.slug}/assignments/${sub.assignmentId}`,
  );
  revalidatePath("/trainer", "layout");
  redirect("/trainer/assignments");
}
