import Link from "next/link";
import { getCourseForStudent, getStudent } from "@/lib/student";
import { fmtDateTime } from "@/lib/format";
import { StatusBadge } from "@/components/ui/status-badge";
import { ProgressBar } from "@/components/ui/progress-bar";

export default async function CoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await getStudent();
  const c = await getCourseForStudent(user.id, slug);

  return (
    <div className="space-y-8">
      <Link href="/dashboard" className="text-sm text-brand-600 hover:underline">← Dashboard</Link>
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">{c.course.title}</h1>
        <p className="text-foreground/70">{c.course.summary}</p>
        <ProgressBar value={c.percent} label={`${c.course.title} progress`} />
        <p className="text-sm text-foreground/70">{c.completed}/{c.total} lessons · {c.percent}%</p>
      </div>

      <section className="space-y-4" aria-label="Curriculum">
        {c.course.modules.map((m) => (
          <div key={m.id} className="rounded-xl border border-black/10 bg-surface">
            <h2 className="border-b border-black/10 px-5 py-3 font-semibold">{m.title}</h2>
            <ul>
              {m.lessons.map((l) => (
                <li key={l.id}>
                  <Link
                    href={`/dashboard/courses/${slug}/lessons/${l.id}`}
                    className="flex items-center justify-between px-5 py-3 hover:bg-muted"
                  >
                    <span className="flex items-center gap-3">
                      <span aria-hidden className={c.done.has(l.id) ? "text-green-600" : "text-foreground/30"}>
                        {c.done.has(l.id) ? "●" : "○"}
                      </span>
                      <span>{l.title}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-xs uppercase text-foreground/70">{l.type}</span>
                    </span>
                    <span className="text-sm text-foreground/70">{l.durationMin} min</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {c.course.assignments.length > 0 && (
        <section className="space-y-3" aria-label="Assignments">
          <h2 className="text-lg font-semibold">Assignments</h2>
          <ul className="space-y-3">
            {c.course.assignments.map((a) => {
              const sub = c.assignmentSubs.get(a.id);
              const overdue = !sub && a.dueAt && a.dueAt < new Date();
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 bg-surface p-5">
                  <div>
                    <Link href={`/dashboard/courses/${slug}/assignments/${a.id}`} className="font-semibold text-brand-600 hover:underline">{a.title}</Link>
                    {a.dueAt && <p className="text-sm text-foreground/70">Due {fmtDateTime(a.dueAt)}</p>}
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${sub?.gradedAt ? "bg-green-100 text-green-800" : sub ? "bg-amber-100 text-amber-800" : overdue ? "bg-red-100 text-red-800" : "bg-muted text-foreground/70"}`}>
                    {sub?.gradedAt ? `Graded ${sub.score}/${a.maxScore}` : sub ? "Submitted" : overdue ? "Overdue" : "Not submitted"}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {c.course.projects.length > 0 && (
        <section className="space-y-3" aria-label="Projects">
          <h2 className="text-lg font-semibold">Projects</h2>
          <ul className="space-y-3">
            {c.course.projects.map((p) => (
              <li key={p.id} className="rounded-xl border border-black/10 bg-surface p-5">
                <div className="flex items-center justify-between gap-3">
                  <Link href={`/dashboard/courses/${slug}/projects/${p.id}`} className="font-semibold text-brand-600 hover:underline">{p.title}</Link>
                  <StatusBadge status={c.projectStatus.get(p.id) ?? "NOT_STARTED"} />
                </div>
                <p className="mt-1 text-sm text-foreground/70">{p.brief}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
