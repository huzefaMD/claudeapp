import Link from "next/link";
import { notFound } from "next/navigation";
import { getCourseForStudent, getStudent } from "@/lib/student";
import { fmtDateTime } from "@/lib/format";
import { AssignmentForm } from "./assignment-form";

export default async function AssignmentPage({
  params,
}: {
  params: Promise<{ slug: string; assignmentId: string }>;
}) {
  const { slug, assignmentId } = await params;
  const user = await getStudent();
  const c = await getCourseForStudent(user.id, slug);
  const a = c.course.assignments.find((x) => x.id === assignmentId);
  if (!a) notFound();
  const sub = c.assignmentSubs.get(a.id);
  const graded = !!sub?.gradedAt;
  const late = !!(sub && a.dueAt && sub.submittedAt > a.dueAt);

  return (
    <div className="space-y-6">
      <Link href={`/dashboard/courses/${slug}`} className="text-sm text-brand-600 hover:underline">← {c.course.title}</Link>
      <header>
        <h1 className="text-2xl font-bold">{a.title}</h1>
        <p className="text-sm text-foreground/70">
          Max score {a.maxScore}{a.dueAt && ` · Due ${fmtDateTime(a.dueAt)}`}
        </p>
      </header>
      <section className="whitespace-pre-wrap rounded-xl border border-black/10 bg-surface p-5">{a.instructions}</section>

      {graded && sub && (
        <section className="space-y-2 rounded-xl bg-green-50 p-5" aria-label="Grade">
          <p className="text-lg font-semibold">Score: {sub.score}/{a.maxScore}</p>
          {sub.feedback && <p className="whitespace-pre-wrap text-sm">{sub.feedback}</p>}
        </section>
      )}

      {sub && (
        <section className="space-y-2 rounded-xl border border-black/10 bg-surface p-5" aria-label="Your submission">
          <p className="text-sm font-semibold">
            Submitted {fmtDateTime(sub.submittedAt)}{late && <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800">Late</span>}
          </p>
          {sub.answer && <p className="whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm">{sub.answer}</p>}
          {sub.fileKey && <p className="text-sm">File: <a className="text-brand-600 underline" href={`/api/assignment-files/${sub.id}`}>{sub.fileName}</a></p>}
        </section>
      )}

      {!graded && <AssignmentForm assignmentId={a.id} existingAnswer={sub?.answer ?? ""} resubmit={!!sub} />}
    </div>
  );
}
