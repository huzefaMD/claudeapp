"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, str, type ActionResult } from "@/lib/admin";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";

const done = () => revalidatePath("/admin", "layout");
const optDate = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.coerce.date().optional());

const batchSchema = z.object({
  name: z.string().trim().min(3, "Batch name must be at least 3 characters.").max(100),
  status: z.enum(["UPCOMING", "RUNNING", "FINISHED"]),
  startDate: optDate,
  endDate: optDate,
}).refine((b) => !b.startDate || !b.endDate || b.endDate >= b.startDate, { message: "End date can't be before the start date." });

export async function createBatch(fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = batchSchema.safeParse({ name: str(fd, "name"), status: str(fd, "status") || "UPCOMING", startDate: str(fd, "startDate"), endDate: str(fd, "endDate") });
  if (!p.success) return { error: p.error.issues[0].message };
  const course = await db.course.findUnique({ where: { id: str(fd, "courseId") } });
  if (!course) return { error: "Choose a course." };
  if (course.status !== "PUBLISHED") return { error: "Only published courses can have batches." };

  const batch = await db.batch.create({ data: { ...p.data, courseId: course.id } });
  await audit(admin.id, "batch.create", "Batch", batch.id, { courseId: course.id });
  done();
  redirect(`/admin/batches/${batch.id}`);
}

export async function updateBatch(batchId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = batchSchema.safeParse({ name: str(fd, "name"), status: str(fd, "status"), startDate: str(fd, "startDate"), endDate: str(fd, "endDate") });
  if (!p.success) return { error: p.error.issues[0].message };
  await db.batch.update({ where: { id: batchId }, data: { ...p.data, startDate: p.data.startDate ?? null, endDate: p.data.endDate ?? null } });
  await audit(admin.id, "batch.update", "Batch", batchId, { status: p.data.status });
  done();
  return { ok: true, message: "Batch saved." };
}

export async function deleteBatch(batchId: string, _fd?: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const n = await db.enrollment.count({ where: { batchId } });
  if (n > 0) return { error: "This batch has enrollments. Mark it Finished instead of deleting." };
  await db.batch.delete({ where: { id: batchId } });
  await audit(admin.id, "batch.delete", "Batch", batchId);
  done();
  redirect("/admin/batches");
}

export async function addTrainer(batchId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const trainer = await db.user.findFirst({ where: { id: str(fd, "trainerId"), role: "TRAINER", status: "ACTIVE" } });
  if (!trainer) return { error: "Choose an active trainer." };
  if (!(await db.batch.findUnique({ where: { id: batchId }, select: { id: true } }))) return { error: "Batch not found." };
  await db.batchTrainer.upsert({
    where: { batchId_trainerId: { batchId, trainerId: trainer.id } },
    update: {}, create: { batchId, trainerId: trainer.id },
  });
  await audit(admin.id, "batch.add_trainer", "Batch", batchId, { trainerId: trainer.id });
  done();
  return { ok: true };
}

export async function removeTrainer(batchId: string, trainerId: string, _fd?: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  await db.batchTrainer.deleteMany({ where: { batchId, trainerId } });
  await audit(admin.id, "batch.remove_trainer", "Batch", batchId, { trainerId });
  done();
  return { ok: true };
}

export async function enrollStudent(batchId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const batch = await db.batch.findUnique({ where: { id: batchId }, include: { course: true } });
  if (!batch) return { error: "Batch not found." };
  if (batch.course.status !== "PUBLISHED") return { error: "The course isn't published." };
  const student = await db.user.findFirst({ where: { id: str(fd, "studentId"), role: "STUDENT", status: "ACTIVE" } });
  if (!student) return { error: "Choose an active student." };

  const existing = await db.enrollment.findUnique({ where: { studentId_courseId: { studentId: student.id, courseId: batch.courseId } } });
  if (existing && existing.status !== "DROPPED") {
    if (existing.batchId === batchId) return { error: `${student.name} is already in this batch.` };
    if (existing.batchId) return { error: `${student.name} is already enrolled in another batch of this course.` };
  }
  const enrollment = existing
    ? await db.enrollment.update({ where: { id: existing.id }, data: { batchId, status: "ACTIVE" } })
    : await db.enrollment.create({ data: { studentId: student.id, courseId: batch.courseId, batchId } });
  await audit(admin.id, "enrollment.create", "Enrollment", enrollment.id, { studentId: student.id, batchId });
  done();
  return { ok: true, message: `Enrolled ${student.name}.` };
}

export async function removeEnrollment(enrollmentId: string, _fd?: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const e = await db.enrollment.findUnique({ where: { id: enrollmentId } });
  if (!e) return { error: "Enrollment not found." };
  // Soft-drop: keeps progress and submissions, removes access.
  await db.enrollment.update({ where: { id: enrollmentId }, data: { status: "DROPPED" } });
  await audit(admin.id, "enrollment.drop", "Enrollment", enrollmentId, { studentId: e.studentId });
  done();
  return { ok: true };
}
