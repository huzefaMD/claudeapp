import { db } from "@/lib/db";

export type ProgressRow = {
  studentName: string;
  studentEmail: string;
  courseId: string;
  courseTitle: string;
  batchId: string | null;
  batchName: string;
  enrollmentStatus: string;
  enrolledAt: Date;
  lessonsDone: number;
  lessonsTotal: number;
  projectsApproved: number;
  projectsTotal: number;
  assignmentsGraded: number;
  assignmentAvgPct: number | null; // mean of score/maxScore over graded assignments
  certificateCode: string | null;
  certificateRevoked: boolean;
};

const key = (studentId: string, courseId: string) => `${studentId}:${courseId}`;
const bump = (m: Map<string, number>, k: string, by = 1) => m.set(k, (m.get(k) ?? 0) + by);

/** One row per (student, course) enrollment, computed with a fixed number of queries (no N+1). */
export async function getProgressRows(filter: { courseId?: string; batchId?: string } = {}): Promise<ProgressRow[]> {
  const enrollments = await db.enrollment.findMany({
    where: { ...(filter.courseId ? { courseId: filter.courseId } : {}), ...(filter.batchId ? { batchId: filter.batchId } : {}) },
    orderBy: [{ course: { title: "asc" } }, { student: { name: "asc" } }],
    include: { student: { select: { name: true, email: true } }, course: { select: { title: true } }, batch: { select: { name: true } } },
  });
  if (enrollments.length === 0) return [];

  const studentIds = [...new Set(enrollments.map((e) => e.studentId))];
  const courseIds = [...new Set(enrollments.map((e) => e.courseId))];

  const [modules, projectTotals, progress, approved, graded, certs] = await Promise.all([
    db.module.findMany({ where: { courseId: { in: courseIds } }, select: { courseId: true, _count: { select: { lessons: true } } } }),
    db.project.groupBy({ by: ["courseId"], where: { courseId: { in: courseIds } }, _count: { _all: true } }),
    db.lessonProgress.findMany({
      where: { studentId: { in: studentIds }, completedAt: { not: null }, lesson: { module: { courseId: { in: courseIds } } } },
      select: { studentId: true, lesson: { select: { module: { select: { courseId: true } } } } },
    }),
    db.studentProject.findMany({
      where: { studentId: { in: studentIds }, status: "APPROVED", project: { courseId: { in: courseIds } } },
      select: { studentId: true, project: { select: { courseId: true } } },
    }),
    db.assignmentSubmission.findMany({
      where: { studentId: { in: studentIds }, gradedAt: { not: null }, assignment: { courseId: { in: courseIds } } },
      select: { studentId: true, score: true, assignment: { select: { courseId: true, maxScore: true } } },
    }),
    db.certificate.findMany({ where: { studentId: { in: studentIds }, courseId: { in: courseIds } } }),
  ]);

  const lessonsTotal = new Map<string, number>();
  for (const m of modules) bump(lessonsTotal, m.courseId, m._count.lessons);
  const projTotal = new Map(projectTotals.map((p) => [p.courseId, p._count._all]));
  const done = new Map<string, number>();
  for (const p of progress) bump(done, key(p.studentId, p.lesson.module.courseId));
  const appr = new Map<string, number>();
  for (const a of approved) bump(appr, key(a.studentId, a.project.courseId));
  const pctSum = new Map<string, number>();
  const pctN = new Map<string, number>();
  for (const g of graded) {
    const k = key(g.studentId, g.assignment.courseId);
    bump(pctSum, k, (100 * (g.score ?? 0)) / g.assignment.maxScore);
    bump(pctN, k);
  }
  const certBy = new Map(certs.map((c) => [key(c.studentId, c.courseId), c]));

  return enrollments.map((e) => {
    const k = key(e.studentId, e.courseId);
    const n = pctN.get(k) ?? 0;
    const cert = certBy.get(k);
    return {
      studentName: e.student.name,
      studentEmail: e.student.email,
      courseId: e.courseId,
      courseTitle: e.course.title,
      batchId: e.batchId,
      batchName: e.batch?.name ?? "",
      enrollmentStatus: e.status,
      enrolledAt: e.enrolledAt,
      lessonsDone: done.get(k) ?? 0,
      lessonsTotal: lessonsTotal.get(e.courseId) ?? 0,
      projectsApproved: appr.get(k) ?? 0,
      projectsTotal: projTotal.get(e.courseId) ?? 0,
      assignmentsGraded: n,
      assignmentAvgPct: n === 0 ? null : Math.round((pctSum.get(k) ?? 0) / n),
      certificateCode: cert?.code ?? null,
      certificateRevoked: !!cert?.revokedAt,
    };
  });
}

export type Summary = {
  id: string;
  label: string;
  sublabel: string;
  enrolled: number; // not dropped
  completed: number; // holds a valid (non-revoked) certificate
  avgLessonPct: number;
  projectsApproved: number;
  projectsPossible: number;
  avgAssignmentPct: number | null;
};

/** Course- or batch-level rollup of progress rows. Dropped enrollments are excluded. */
export function summarize(rows: ProgressRow[], by: "course" | "batch"): Summary[] {
  const groups = new Map<string, { label: string; sublabel: string; rows: ProgressRow[] }>();
  for (const r of rows) {
    if (r.enrollmentStatus === "DROPPED") continue;
    if (by === "batch" && !r.batchId) continue;
    const id = by === "course" ? r.courseId : r.batchId!;
    const g = groups.get(id) ?? { label: by === "course" ? r.courseTitle : r.batchName, sublabel: by === "course" ? "" : r.courseTitle, rows: [] };
    g.rows.push(r);
    groups.set(id, g);
  }
  return [...groups].map(([id, g]) => {
    const pcts = g.rows.map((r) => (r.lessonsTotal === 0 ? 0 : (100 * r.lessonsDone) / r.lessonsTotal));
    const graded = g.rows.filter((r) => r.assignmentAvgPct !== null);
    return {
      id,
      label: g.label,
      sublabel: g.sublabel,
      enrolled: g.rows.length,
      completed: g.rows.filter((r) => r.certificateCode && !r.certificateRevoked).length,
      avgLessonPct: Math.round(pcts.reduce((a, b) => a + b, 0) / g.rows.length),
      projectsApproved: g.rows.reduce((a, r) => a + r.projectsApproved, 0),
      projectsPossible: g.rows.reduce((a, r) => a + r.projectsTotal, 0),
      avgAssignmentPct: graded.length === 0 ? null : Math.round(graded.reduce((a, r) => a + r.assignmentAvgPct!, 0) / graded.length),
    };
  }).sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * RFC 4180 CSV with a UTF-8 BOM (so Excel reads names correctly). Cells starting with
 * = + - @ (or tab/CR) are prefixed with ' so a student-chosen name can't run as a spreadsheet formula.
 */
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    let s = v === null ? "" : String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function progressCsv(rows: ProgressRow[]): string {
  return toCsv([
    ["Student", "Email", "Course", "Batch", "Enrollment", "Enrolled (UTC date)", "Lessons done", "Lessons total", "Lesson %", "Projects approved", "Projects total", "Assignments graded", "Assignment avg %", "Certificate", "Certificate status"],
    ...rows.map((r) => [
      r.studentName, r.studentEmail, r.courseTitle, r.batchName, r.enrollmentStatus.toLowerCase(), r.enrolledAt.toISOString().slice(0, 10),
      r.lessonsDone, r.lessonsTotal, r.lessonsTotal === 0 ? 0 : Math.round((100 * r.lessonsDone) / r.lessonsTotal),
      r.projectsApproved, r.projectsTotal, r.assignmentsGraded, r.assignmentAvgPct,
      r.certificateCode, r.certificateCode ? (r.certificateRevoked ? "revoked" : "valid") : "",
    ]),
  ]);
}
