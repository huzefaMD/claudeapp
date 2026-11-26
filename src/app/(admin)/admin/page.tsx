import Link from "next/link";
import { db } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";

function Stat({ label, value, href }: { label: string; value: number; href?: string }) {
  const body = (
    <div className="rounded-xl border border-black/10 bg-surface p-4">
      <p className="text-3xl font-bold">{value}</p>
      <p className="text-sm text-foreground/60">{label}</p>
    </div>
  );
  return href ? <Link href={href} className="block hover:[&>div]:border-brand">{body}</Link> : body;
}

export default async function AdminOverview() {
  const [students, trainers, admins, courses, published, batches, enrollments, pendingReviews, pendingGrading, logs] = await Promise.all([
    db.user.count({ where: { role: "STUDENT", status: "ACTIVE" } }),
    db.user.count({ where: { role: "TRAINER", status: "ACTIVE" } }),
    db.user.count({ where: { role: "ADMIN", status: "ACTIVE" } }),
    db.course.count(),
    db.course.count({ where: { status: "PUBLISHED" } }),
    db.batch.count({ where: { status: { not: "FINISHED" } } }),
    db.enrollment.count({ where: { status: { not: "DROPPED" } } }),
    db.studentProject.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }),
    db.assignmentSubmission.count({ where: { gradedAt: null } }),
    db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 10, include: { actor: { select: { name: true } } } }),
  ]);

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Admin overview</h1>
      <section aria-label="Summary" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Active students" value={students} href="/admin/users?role=STUDENT" />
        <Stat label="Active trainers" value={trainers} href="/admin/users?role=TRAINER" />
        <Stat label="Admins" value={admins} href="/admin/users?role=ADMIN" />
        <Stat label="Active enrollments" value={enrollments} />
        <Stat label={`Courses (${published} published)`} value={courses} href="/admin/courses" />
        <Stat label="Open batches" value={batches} href="/admin/batches" />
        <Stat label="Projects in review" value={pendingReviews} />
        <Stat label="Assignments ungraded" value={pendingGrading} />
      </section>

      <section aria-labelledby="audit-h" className="space-y-3">
        <h2 id="audit-h" className="text-lg font-semibold">Recent admin activity</h2>
        {logs.length === 0 ? (
          <p className="rounded-xl bg-surface p-5 text-sm text-foreground/70">No activity yet.</p>
        ) : (
          <ul className="divide-y divide-black/5 rounded-xl border border-black/10 bg-surface text-sm">
            {logs.map((l) => (
              <li key={l.id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
                <span><span className="font-medium">{l.actor?.name ?? "System"}</span> · {l.action} · {l.entity}</span>
                <span className="text-foreground/50">{fmtDateTime(l.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
