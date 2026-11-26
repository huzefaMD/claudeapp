"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, str, type ActionResult } from "@/lib/admin";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";

const done = () => revalidatePath("/admin", "layout");
const first = (e: z.ZodError) => ({ error: e.issues[0].message });
const optUrl = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().trim().max(500).url("Enter a valid URL")
    .refine((u) => /^https?:\/\//i.test(u), "URL must start with http:// or https://").optional(),
);
const optInt = (min: number, max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.coerce.number().int().min(min).max(max).optional());

// ───────── course details ─────────
const courseSchema = z.object({
  title: z.string().trim().min(3).max(120),
  summary: z.string().trim().min(10, "Summary must be at least 10 characters.").max(300),
  description: z.string().trim().max(10000).optional(),
  level: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
  durationHrs: z.coerce.number().int().min(0).max(2000),
});

export async function updateCourse(courseId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = courseSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return first(p.error);
  const course = await db.course.findUnique({ where: { id: courseId } });
  if (!course) return { error: "Course not found." };
  if (p.data.status === "PUBLISHED") {
    const lessons = await db.lesson.count({ where: { module: { courseId } } });
    if (lessons === 0) return { error: "Add at least one lesson before publishing." };
  }
  await db.course.update({ where: { id: courseId }, data: { ...p.data, description: p.data.description || null } });
  await audit(admin.id, "course.update", "Course", courseId, { status: p.data.status });
  done();
  return { ok: true, message: "Course saved." };
}

// ───────── modules ─────────
export async function addModule(courseId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const title = z.string().trim().min(1, "Module title is required.").max(120).safeParse(str(fd, "title"));
  if (!title.success) return first(title.error);
  if (!(await db.course.findUnique({ where: { id: courseId }, select: { id: true } }))) return { error: "Course not found." };
  const max = await db.module.aggregate({ where: { courseId }, _max: { position: true } });
  try {
    const m = await db.module.create({ data: { courseId, title: title.data, position: (max._max.position ?? 0) + 1 } });
    await audit(admin.id, "module.create", "Module", m.id, { courseId });
  } catch { return { error: "Something went wrong — try again." }; }
  done();
  return { ok: true };
}

export async function renameModule(moduleId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const title = z.string().trim().min(1).max(120).safeParse(str(fd, "title"));
  if (!title.success) return { error: "Module title is required." };
  await db.module.update({ where: { id: moduleId }, data: { title: title.data } });
  await audit(admin.id, "module.update", "Module", moduleId);
  done();
  return { ok: true, message: "Renamed." };
}

export async function deleteModule(moduleId: string, _fd?: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  await db.module.delete({ where: { id: moduleId } }); // lessons + progress cascade
  await audit(admin.id, "module.delete", "Module", moduleId);
  done();
  return { ok: true };
}

export async function moveModule(moduleId: string, dir: "up" | "down", _fd?: FormData): Promise<ActionResult> {
  await requireRole("ADMIN");
  const m = await db.module.findUnique({ where: { id: moduleId } });
  if (!m) return { error: "Module not found." };
  const sibs = await db.module.findMany({ where: { courseId: m.courseId }, orderBy: { position: "asc" }, select: { id: true, position: true } });
  const n = sibs[sibs.findIndex((s) => s.id === m.id) + (dir === "up" ? -1 : 1)];
  if (!n) return { ok: true };
  // (courseId, position) is unique: park one row at -1 while swapping.
  await db.$transaction([
    db.module.update({ where: { id: m.id }, data: { position: -1 } }),
    db.module.update({ where: { id: n.id }, data: { position: m.position } }),
    db.module.update({ where: { id: m.id }, data: { position: n.position } }),
  ]);
  done();
  return { ok: true };
}

// ───────── lessons ─────────
const lessonSchema = z.object({
  title: z.string().trim().min(1, "Lesson title is required.").max(150),
  type: z.enum(["VIDEO", "ARTICLE", "LAB", "QUIZ"]),
  durationMin: z.coerce.number().int().min(0).max(1000),
  videoUrl: optUrl,
  content: z.string().max(20000).optional(),
});

export async function addLesson(moduleId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = lessonSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return first(p.error);
  if (!(await db.module.findUnique({ where: { id: moduleId }, select: { id: true } }))) return { error: "Module not found." };
  const max = await db.lesson.aggregate({ where: { moduleId }, _max: { position: true } });
  try {
    const l = await db.lesson.create({ data: { ...p.data, content: p.data.content || null, moduleId, position: (max._max.position ?? 0) + 1 } });
    await audit(admin.id, "lesson.create", "Lesson", l.id, { moduleId });
  } catch { return { error: "Something went wrong — try again." }; }
  done();
  return { ok: true };
}

export async function updateLesson(lessonId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = lessonSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return first(p.error);
  await db.lesson.update({ where: { id: lessonId }, data: { ...p.data, videoUrl: p.data.videoUrl ?? null, content: p.data.content || null } });
  await audit(admin.id, "lesson.update", "Lesson", lessonId);
  done();
  return { ok: true, message: "Lesson saved." };
}

export async function deleteLesson(lessonId: string, _fd?: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  await db.lesson.delete({ where: { id: lessonId } });
  await audit(admin.id, "lesson.delete", "Lesson", lessonId);
  done();
  return { ok: true };
}

export async function moveLesson(lessonId: string, dir: "up" | "down", _fd?: FormData): Promise<ActionResult> {
  await requireRole("ADMIN");
  const l = await db.lesson.findUnique({ where: { id: lessonId } });
  if (!l) return { error: "Lesson not found." };
  const sibs = await db.lesson.findMany({ where: { moduleId: l.moduleId }, orderBy: { position: "asc" }, select: { id: true, position: true } });
  const n = sibs[sibs.findIndex((s) => s.id === l.id) + (dir === "up" ? -1 : 1)];
  if (!n) return { ok: true };
  await db.$transaction([
    db.lesson.update({ where: { id: l.id }, data: { position: -1 } }),
    db.lesson.update({ where: { id: n.id }, data: { position: l.position } }),
    db.lesson.update({ where: { id: l.id }, data: { position: n.position } }),
  ]);
  done();
  return { ok: true };
}

// ───────── projects ─────────
const projectSchema = z.object({
  title: z.string().trim().min(3, "Project title must be at least 3 characters.").max(150),
  brief: z.string().trim().min(10, "Brief must be at least 10 characters.").max(5000),
  requirements: z.string().max(5000).transform((s) => s.split("\n").map((r) => r.trim()).filter(Boolean)).pipe(z.array(z.string().max(300)).max(20, "At most 20 requirements.")),
  dueInDays: optInt(1, 365),
});

export async function addProject(courseId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = projectSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return first(p.error);
  if (!(await db.course.findUnique({ where: { id: courseId }, select: { id: true } }))) return { error: "Course not found." };
  const max = await db.project.aggregate({ where: { courseId }, _max: { position: true } });
  const pr = await db.project.create({ data: { ...p.data, courseId, position: (max._max.position ?? 0) + 1 } });
  await audit(admin.id, "project.create", "Project", pr.id, { courseId });
  done();
  return { ok: true };
}

export async function updateProject(projectId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = projectSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return first(p.error);
  await db.project.update({ where: { id: projectId }, data: { ...p.data, dueInDays: p.data.dueInDays ?? null } });
  await audit(admin.id, "project.update", "Project", projectId);
  done();
  return { ok: true, message: "Project saved." };
}

export async function deleteProject(projectId: string, _fd?: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const n = await db.studentProject.count({ where: { projectId, status: { not: "NOT_STARTED" } } });
  if (n > 0) return { error: `${n} student(s) have started this project; it can't be deleted.` };
  await db.project.delete({ where: { id: projectId } });
  await audit(admin.id, "project.delete", "Project", projectId);
  done();
  return { ok: true };
}

// ───────── assignments ─────────
const assignmentSchema = z.object({
  title: z.string().trim().min(3, "Assignment title must be at least 3 characters.").max(150),
  instructions: z.string().trim().min(10, "Instructions must be at least 10 characters.").max(10000),
  maxScore: z.coerce.number().int().min(1).max(1000),
  dueAt: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.coerce.date().optional()),
});

export async function addAssignment(courseId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = assignmentSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return first(p.error);
  if (!(await db.course.findUnique({ where: { id: courseId }, select: { id: true } }))) return { error: "Course not found." };
  const a = await db.assignment.create({ data: { ...p.data, courseId } });
  await audit(admin.id, "assignment.create", "Assignment", a.id, { courseId });
  done();
  return { ok: true };
}

export async function updateAssignment(assignmentId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = assignmentSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return first(p.error);
  const graded = await db.assignmentSubmission.count({ where: { assignmentId, score: { gt: p.data.maxScore } } });
  if (graded > 0) return { error: "Some graded scores already exceed that max score." };
  await db.assignment.update({ where: { id: assignmentId }, data: { ...p.data, dueAt: p.data.dueAt ?? null } });
  await audit(admin.id, "assignment.update", "Assignment", assignmentId);
  done();
  return { ok: true, message: "Assignment saved." };
}

export async function deleteAssignment(assignmentId: string, _fd?: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const n = await db.assignmentSubmission.count({ where: { assignmentId } });
  if (n > 0) return { error: `${n} submission(s) exist; it can't be deleted.` };
  await db.assignment.delete({ where: { id: assignmentId } });
  await audit(admin.id, "assignment.delete", "Assignment", assignmentId);
  done();
  return { ok: true };
}
