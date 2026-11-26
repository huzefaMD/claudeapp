import Link from "next/link";
import { db } from "@/lib/db";
import { getEligibility } from "@/lib/certificates";
import { getStudent } from "@/lib/student";
import { fmtDateTime } from "@/lib/format";

export default async function StudentCertificates() {
  const user = await getStudent();
  const [certs, enrollments] = await Promise.all([
    db.certificate.findMany({ where: { studentId: user.id }, orderBy: { issuedAt: "desc" }, include: { course: { select: { title: true } } } }),
    db.enrollment.findMany({ where: { studentId: user.id, status: "ACTIVE" }, include: { course: { select: { id: true, title: true } } } }),
  ]);
  const earned = new Set(certs.map((c) => c.courseId));
  const inProgress = await Promise.all(
    enrollments.filter((e) => !earned.has(e.courseId)).map(async (e) => ({ course: e.course, el: await getEligibility(user.id, e.courseId) })),
  );

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Certificates</h1>

      <section aria-label="Earned" className="space-y-3">
        <h2 className="text-lg font-semibold">Earned</h2>
        {certs.length === 0 ? (
          <p className="rounded-xl bg-surface p-5 text-sm text-foreground/70">No certificates yet. Finish every lesson and get every project approved to earn one.</p>
        ) : (
          <ul className="space-y-3">
            {certs.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 bg-surface p-4">
                <div>
                  <p className="font-semibold">{c.course.title}</p>
                  <p className="text-sm text-foreground/70">Issued {fmtDateTime(c.issuedAt)} · <span className="font-mono">{c.code}</span></p>
                </div>
                <div className="flex items-center gap-3">
                  {c.revokedAt && <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-800">Revoked</span>}
                  <Link href={`/verify/${c.code}`} className="text-sm text-brand-600 hover:underline">View / share</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {inProgress.length > 0 && (
        <section aria-label="In progress" className="space-y-3">
          <h2 className="text-lg font-semibold">In progress</h2>
          <ul className="space-y-3">
            {inProgress.map(({ course, el }) => (
              <li key={course.id} className="rounded-xl border border-black/10 bg-surface p-4">
                <p className="font-semibold">{course.title}</p>
                <p className="text-sm text-foreground/70">
                  Lessons {el.lessonsDone}/{el.lessonsTotal} · Projects approved {el.projectsApproved}/{el.projectsTotal}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
