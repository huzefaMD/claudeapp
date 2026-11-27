"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";
import { emailUsers } from "@/lib/notify";
import { mimeFor, safeFileName, storage, validateFiles } from "@/lib/storage";

export type AssignState = { error?: string; ok?: boolean; values?: { answer: string } } | undefined;

export async function submitAssignment(_prev: AssignState, formData: FormData): Promise<AssignState> {
  const values = { answer: String(formData.get("answer") ?? "") };
  const fail = (error: string): AssignState => ({ error, values });
  const answer = values.answer.trim();
  if (answer.length > 10000) return fail("Answer is too long (max 10,000 characters).");

  const files = formData.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  const fileError = validateFiles(files, 1);
  if (fileError) return fail(fileError);

  const user = await requireRole("STUDENT");
  const assignment = await db.assignment.findUnique({
    where: { id: String(formData.get("assignmentId") ?? "") },
    include: { course: { select: { slug: true } } },
  });
  if (!assignment) return fail("Assignment not found.");
  const enrollment = await db.enrollment.findUnique({
    where: { studentId_courseId: { studentId: user.id, courseId: assignment.courseId } },
  });
  if (!enrollment || enrollment.status === "DROPPED") return fail("You are not enrolled in this course.");

  const existing = await db.assignmentSubmission.findUnique({
    where: { assignmentId_studentId: { assignmentId: assignment.id, studentId: user.id } },
  });
  if (existing?.gradedAt) return fail("This assignment has already been graded.");
  if (!answer && files.length === 0 && !existing?.fileKey) return fail("Write an answer or attach a file.");

  const file = files[0];
  const fileData = file
    ? {
        fileKey: await storage.put(Buffer.from(await file.arrayBuffer())),
        fileName: safeFileName(file.name),
        mimeType: mimeFor(file.name),
        sizeBytes: file.size,
      }
    : {};
  const data = { answer: answer || null, submittedAt: new Date(), ...fileData };

  if (existing) {
    // Guard: a grade landing between our read and this write must win.
    const res = await db.assignmentSubmission.updateMany({ where: { id: existing.id, gradedAt: null }, data });
    if (res.count !== 1) return fail("This assignment has already been graded.");
  } else {
    try {
      await db.assignmentSubmission.create({ data: { assignmentId: assignment.id, studentId: user.id, ...data } });
    } catch {
      return fail("Something went wrong — please try again.");
    }
  }

  if (enrollment.batchId) {
    const trainers = await db.batchTrainer.findMany({ where: { batchId: enrollment.batchId } });
    const sub = await db.assignmentSubmission.findUnique({
      where: { assignmentId_studentId: { assignmentId: assignment.id, studentId: user.id } },
      select: { id: true },
    });
    await db.notification.createMany({
      data: trainers.map((t) => ({
        userId: t.trainerId,
        type: "ASSIGNMENT" as const,
        message: `${user.name} submitted "${assignment.title}"`,
        link: `/trainer/assignments/${sub!.id}`,
      })),
    });
    void emailUsers(trainers.map((t) => t.trainerId), `${user.name} submitted "${assignment.title}"`, `${user.name} submitted the assignment "${assignment.title}" and it's ready to grade.`, `/trainer/assignments/${sub!.id}`);
  }
  revalidatePath(`/dashboard/courses/${assignment.course.slug}`);
  revalidatePath(`/dashboard/courses/${assignment.course.slug}/assignments/${assignment.id}`);
  return { ok: true };
}
