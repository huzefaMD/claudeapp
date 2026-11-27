import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { emailUsers } from "@/lib/notify";

// No 0/O/1/I/L: codes are read aloud and typed by humans. 31^12 ≈ 2^59 possibilities.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateCode() {
  const chars = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]);
  return `HZ-${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8).join("")}`;
}

export function normalizeCode(raw: string) {
  return raw.trim().toUpperCase();
}

/**
 * Eligible when the student is enrolled and has completed every lesson and has every
 * project in the course approved. (Assignments are graded work but don't gate the certificate.)
 */
export async function getEligibility(studentId: string, courseId: string) {
  const [lessonsTotal, lessonsDone, projectsTotal, projectsApproved, enrollment] = await Promise.all([
    db.lesson.count({ where: { module: { courseId } } }),
    db.lessonProgress.count({ where: { studentId, completedAt: { not: null }, lesson: { module: { courseId } } } }),
    db.project.count({ where: { courseId } }),
    db.studentProject.count({ where: { studentId, status: "APPROVED", project: { courseId } } }),
    db.enrollment.findUnique({ where: { studentId_courseId: { studentId, courseId } } }),
  ]);
  const enrolled = !!enrollment && enrollment.status !== "DROPPED";
  return {
    lessonsTotal, lessonsDone, projectsTotal, projectsApproved,
    eligible: enrolled && lessonsTotal > 0 && lessonsDone >= lessonsTotal && projectsApproved >= projectsTotal,
  };
}

/** Idempotent: safe to call after any event that might complete a course. Returns the new certificate, or null. */
export async function issueCertificateIfEligible(studentId: string, courseId: string) {
  // A revoked certificate still counts as "existing": revocation must not be undone by the next trigger.
  if (await db.certificate.findUnique({ where: { studentId_courseId: { studentId, courseId } } })) return null;
  if (!(await getEligibility(studentId, courseId)).eligible) return null;

  const course = await db.course.findUnique({ where: { id: courseId }, select: { title: true } });
  if (!course) return null;
  try {
    const issued = await db.$transaction(async (tx) => {
      const cert = await tx.certificate.create({ data: { code: generateCode(), studentId, courseId } });
      await tx.enrollment.updateMany({ where: { studentId, courseId, status: "ACTIVE" }, data: { status: "COMPLETED" } });
      await tx.notification.create({
        data: { userId: studentId, type: "CERTIFICATE", message: `You earned a certificate for "${course.title}"`, link: "/dashboard/certificates" },
      });
      await tx.auditLog.create({ data: { action: "certificate.issue", entity: "Certificate", entityId: cert.id, meta: { studentId, courseId } } });
      return cert;
    });
    void emailUsers([studentId], `You earned a certificate: ${course.title}`, `Congratulations! You've completed "${course.title}". Your certificate code is ${issued.code}. You can view, print and share it from your certificates page.`, "/dashboard/certificates");
    return issued;
  } catch (e) {
    // Two triggers racing: the unique (studentId, courseId) constraint means one wins.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  }
}
