"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { issueCertificateIfEligible } from "@/lib/certificates";
import { requireRole } from "@/lib/guards";
import { emailUsers } from "@/lib/notify";
import { trainerCanReview } from "@/lib/trainer";
import { allowedFrom, targetOf } from "@/lib/workflow";

export type ReviewState =
  | { error?: string; values?: { decision: string; score: string; feedback: string } }
  | undefined;

async function loadForTrainer(studentProjectId: string) {
  const trainer = await requireRole("TRAINER");
  const sp = await db.studentProject.findUnique({
    where: { id: studentProjectId },
    include: { project: { include: { course: { select: { slug: true } } } } },
  });
  if (!sp || !(await trainerCanReview(trainer.id, sp.studentId, sp.project.courseId))) return null;
  return { trainer, sp };
}

export async function startReview(studentProjectId: string): Promise<void> {
  const ctx = await loadForTrainer(studentProjectId);
  if (!ctx) return;
  await db.studentProject.updateMany({
    where: { id: studentProjectId, status: { in: allowedFrom("startReview") } },
    data: { status: targetOf("startReview") },
  });
  revalidatePath("/trainer", "layout");
}

const reviewSchema = z.object({
  studentProjectId: z.string().min(1),
  decision: z.enum(["APPROVED", "CHANGES_REQUESTED"]),
  score: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : Number(v)),
    z.number().int().min(0).max(100).optional(),
  ),
  feedback: z.string().trim().max(5000),
});

export async function submitReview(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const values = {
    decision: String(formData.get("decision") ?? ""),
    score: String(formData.get("score") ?? ""),
    feedback: String(formData.get("feedback") ?? ""),
  };
  const fail = (error: string): ReviewState => ({ error, values });
  const parsed = reviewSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail("Check the score (0–100) and feedback.");
  const { studentProjectId, decision, score, feedback } = parsed.data;
  if (decision === "CHANGES_REQUESTED" && feedback.length < 10) {
    return fail("Explain what needs to change (at least 10 characters).");
  }

  const ctx = await loadForTrainer(studentProjectId);
  if (!ctx) return fail("You can't review this submission.");
  const { trainer, sp } = ctx;
  const action = decision === "APPROVED" ? "approve" : "requestChanges";

  try {
    await db.$transaction(async (tx) => {
      // Atomic guard: two trainers (or a double click) can't both decide.
      const moved = await tx.studentProject.updateMany({
        where: { id: sp.id, status: { in: allowedFrom(action) } },
        data: { status: targetOf(action) },
      });
      if (moved.count !== 1) throw new Error("STATE");
      const latest = await tx.submission.findFirst({ where: { studentProjectId: sp.id }, orderBy: { version: "desc" } });
      if (!latest) throw new Error("STATE");
      await tx.review.create({
        data: { submissionId: latest.id, reviewerId: trainer.id, decision, score, feedback },
      });
      await tx.notification.create({
        data: {
          userId: sp.studentId,
          type: "REVIEW",
          message: `"${sp.project.title}": ${decision === "APPROVED" ? "approved" : "changes requested"}`,
          link: `/dashboard/courses/${sp.project.course.slug}/projects/${sp.projectId}`,
        },
      });
    });
  } catch (e) {
    if (e instanceof Error && e.message === "STATE") return fail("This submission was already reviewed or isn't awaiting review.");
    throw e;
  }
  const verdict = decision === "APPROVED" ? "approved" : "needs changes";
  void emailUsers(
    [sp.studentId],
    `Your project "${sp.project.title}" ${decision === "APPROVED" ? "was approved" : "needs changes"}`,
    `${trainer.name} reviewed your project (${verdict}${score != null ? `, score ${score}/100` : ""}).${feedback ? `\n\nFeedback:\n${feedback}` : ""}`,
    `/dashboard/courses/${sp.project.course.slug}/projects/${sp.projectId}`,
  );
  if (decision === "APPROVED") await issueCertificateIfEligible(sp.studentId, sp.project.courseId);
  revalidatePath("/trainer", "layout");
  redirect("/trainer");
}
