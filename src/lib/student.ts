import { cache } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";

/** Deduped per request: layout and pages can all call this. */
export const getStudent = cache(() => requireRole("STUDENT"));

export function percent(done: number, total: number) {
  return total === 0 ? 0 : Math.round((done / total) * 100);
}

async function completedLessonIds(studentId: string) {
  const rows = await db.lessonProgress.findMany({
    where: { studentId, completedAt: { not: null } },
    select: { lessonId: true },
  });
  return new Set(rows.map((r) => r.lessonId));
}

export async function getMyCourses(studentId: string) {
  const [enrollments, done] = await Promise.all([
    db.enrollment.findMany({
      where: { studentId, status: { not: "DROPPED" } },
      orderBy: { enrolledAt: "desc" },
      include: {
        batch: { select: { name: true } },
        course: {
          include: {
            modules: {
              orderBy: { position: "asc" },
              include: { lessons: { orderBy: { position: "asc" }, select: { id: true } } },
            },
          },
        },
      },
    }),
    completedLessonIds(studentId),
  ]);

  return enrollments.map((e) => {
    const lessonIds = e.course.modules.flatMap((m) => m.lessons.map((l) => l.id));
    const completed = lessonIds.filter((id) => done.has(id)).length;
    const nextLessonId = lessonIds.find((id) => !done.has(id)) ?? lessonIds[0] ?? null;
    return {
      enrollment: e,
      course: e.course,
      total: lessonIds.length,
      completed,
      percent: percent(completed, lessonIds.length),
      nextLessonId,
    };
  });
}

/** Loads a course only if the student is enrolled in it; otherwise 404. */
export async function getCourseForStudent(studentId: string, slug: string) {
  const enrollment = await db.enrollment.findFirst({
    where: { studentId, status: { not: "DROPPED" }, course: { slug } },
    include: {
      course: {
        include: {
          modules: {
            orderBy: { position: "asc" },
            include: { lessons: { orderBy: { position: "asc" } } },
          },
          projects: { orderBy: { position: "asc" } },
          assignments: { orderBy: { title: "asc" } },
        },
      },
    },
  });
  if (!enrollment) notFound();

  const done = await completedLessonIds(studentId);
  const flat = enrollment.course.modules.flatMap((m) =>
    m.lessons.map((l) => ({ ...l, moduleTitle: m.title })),
  );
  const completed = flat.filter((l) => done.has(l.id)).length;
  const projectStates = await db.studentProject.findMany({
    where: { studentId, projectId: { in: enrollment.course.projects.map((p) => p.id) } },
  });

  const assignmentSubs = await db.assignmentSubmission.findMany({
    where: { studentId, assignmentId: { in: enrollment.course.assignments.map((a) => a.id) } },
  });

  return {
    assignmentSubs: new Map(assignmentSubs.map((a) => [a.assignmentId, a])),
    course: enrollment.course,
    done,
    flat,
    total: flat.length,
    completed,
    percent: percent(completed, flat.length),
    projectStatus: new Map(projectStates.map((s) => [s.projectId, s.status])),
  };
}
