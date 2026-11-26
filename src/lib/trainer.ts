import { cache } from "react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";

export const getTrainer = cache(() => requireRole("TRAINER"));

/** A trainer may touch a student's course work only via a batch they're assigned to. */
export async function trainerCanReview(trainerId: string, studentId: string, courseId: string) {
  const hit = await db.enrollment.findFirst({
    where: { studentId, courseId, batch: { trainers: { some: { trainerId } } } },
    select: { id: true },
  });
  return !!hit;
}

export async function getReviewQueue(trainerId: string) {
  const rows = await db.studentProject.findMany({
    where: {
      status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
      student: { enrollments: { some: { batch: { trainers: { some: { trainerId } } } } } },
    },
    include: {
      student: {
        select: {
          name: true,
          enrollments: {
            where: { batch: { trainers: { some: { trainerId } } } },
            select: { courseId: true, batch: { select: { name: true } } },
          },
        },
      },
      project: { select: { title: true, courseId: true, course: { select: { title: true } } } },
      submissions: { orderBy: { version: "desc" }, take: 1, select: { version: true, submittedAt: true } },
    },
  });
  // Prisma can't correlate enrollment.courseId with project.courseId in one filter.
  return rows
    .map((r) => ({ ...r, enrollment: r.student.enrollments.find((e) => e.courseId === r.project.courseId) }))
    .filter((r) => r.enrollment)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === "SUBMITTED" ? -1 : 1;
      return (a.submissions[0]?.submittedAt.getTime() ?? 0) - (b.submissions[0]?.submittedAt.getTime() ?? 0);
    });
}

/** Ungraded (or all, with `includeGraded`) assignment submissions from students in this trainer's batches. */
export async function getAssignmentQueue(trainerId: string) {
  const rows = await db.assignmentSubmission.findMany({
    where: {
      gradedAt: null,
      student: { enrollments: { some: { batch: { trainers: { some: { trainerId } } } } } },
    },
    orderBy: { submittedAt: "asc" },
    include: {
      assignment: { select: { title: true, maxScore: true, dueAt: true, courseId: true } },
      student: {
        select: {
          name: true,
          enrollments: {
            where: { batch: { trainers: { some: { trainerId } } } },
            select: { courseId: true, batch: { select: { name: true } } },
          },
        },
      },
    },
  });
  return rows
    .map((r) => ({ ...r, enrollment: r.student.enrollments.find((e) => e.courseId === r.assignment.courseId) }))
    .filter((r) => r.enrollment);
}

export async function getTrainerBatches(trainerId: string) {
  return db.batch.findMany({
    where: { trainers: { some: { trainerId } } },
    orderBy: [{ status: "asc" }, { startDate: "desc" }],
    include: {
      course: { select: { title: true } },
      _count: { select: { enrollments: { where: { status: { not: "DROPPED" } } } } },
    },
  });
}

export async function countTrainerStudents(trainerId: string) {
  return db.enrollment.count({
    where: { status: { not: "DROPPED" }, batch: { trainers: { some: { trainerId } } } },
  });
}

/** Per-student progress for one batch; null if the trainer isn't assigned to it. */
export async function getBatchDetail(trainerId: string, batchId: string) {
  const batch = await db.batch.findFirst({
    where: { id: batchId, trainers: { some: { trainerId } } },
    include: {
      course: { select: { id: true, title: true } },
      trainers: { include: { trainer: { select: { name: true } } } },
      enrollments: {
        where: { status: { not: "DROPPED" } },
        orderBy: { student: { name: "asc" } },
        include: { student: { select: { id: true, name: true, email: true } } },
      },
    },
  });
  if (!batch) return null;

  const courseId = batch.course.id;
  const studentIds = batch.enrollments.map((e) => e.student.id);
  const [totalLessons, progress, projects, ungraded] = await Promise.all([
    db.lesson.count({ where: { module: { courseId } } }),
    db.lessonProgress.groupBy({
      by: ["studentId"],
      where: { studentId: { in: studentIds }, completedAt: { not: null }, lesson: { module: { courseId } } },
      _count: { _all: true },
      _max: { completedAt: true },
    }),
    db.project.findMany({ where: { courseId }, orderBy: { position: "asc" }, select: { id: true, title: true } }),
    db.assignmentSubmission.groupBy({
      by: ["studentId"],
      where: { studentId: { in: studentIds }, gradedAt: null, assignment: { courseId } },
      _count: { _all: true },
    }),
  ]);
  const studentProjects = await db.studentProject.findMany({
    where: { studentId: { in: studentIds }, projectId: { in: projects.map((p) => p.id) } },
    select: { id: true, studentId: true, projectId: true, status: true },
  });

  const now = Date.now();
  const WEEK = 7 * 24 * 3600 * 1000;
  const progressBy = new Map(progress.map((p) => [p.studentId, p]));
  const ungradedBy = new Map(ungraded.map((u) => [u.studentId, u._count._all]));
  const rows = batch.enrollments.map((e) => {
    const p = progressBy.get(e.student.id);
    const done = p?._count._all ?? 0;
    return {
      student: e.student,
      done,
      percent: totalLessons === 0 ? 0 : Math.round((done / totalLessons) * 100),
      lastActivity: p?._max.completedAt ?? null,
      // Running batch and no lesson activity in the last 7 days (or ever).
      inactive: batch.status === "RUNNING" && (!p?._max.completedAt || now - p._max.completedAt.getTime() > WEEK),
      ungradedAssignments: ungradedBy.get(e.student.id) ?? 0,
      projects: projects.map((pr) => {
        const sp = studentProjects.find((x) => x.studentId === e.student.id && x.projectId === pr.id);
        return { id: pr.id, title: pr.title, status: sp?.status ?? ("NOT_STARTED" as const), studentProjectId: sp?.id };
      }),
    };
  });
  return { batch, totalLessons, projects, rows };
}
