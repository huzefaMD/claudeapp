import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getCourseForStudent, getStudent } from "@/lib/student";
import { StatusBadge } from "@/components/ui/status-badge";
import { SubmissionHistory } from "@/components/submission-history";
import { startProject } from "./actions";
import { SubmitForm } from "./submit-form";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ slug: string; projectId: string }>;
}) {
  const { slug, projectId } = await params;
  const user = await getStudent();
  const c = await getCourseForStudent(user.id, slug);
  const project = c.course.projects.find((p) => p.id === projectId);
  if (!project) notFound();

  const sp = await db.studentProject.findUnique({
    where: { studentId_projectId: { studentId: user.id, projectId } },
    include: {
      submissions: {
        orderBy: { version: "desc" },
        include: { files: true, reviews: { orderBy: { createdAt: "asc" }, include: { reviewer: { select: { name: true } } } } },
      },
    },
  });
  const status = sp?.status ?? "NOT_STARTED";

  return (
    <div className="space-y-6">
      <Link href={`/dashboard/courses/${slug}`} className="text-sm text-brand-600 hover:underline">← {c.course.title}</Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{project.title}</h1>
        <StatusBadge status={status} />
      </header>
      <section className="space-y-3 rounded-xl border border-black/10 bg-surface p-5">
        <p>{project.brief}</p>
        {project.requirements.length > 0 && (
          <>
            <h2 className="text-sm font-semibold">Requirements</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {project.requirements.map((r) => <li key={r}>{r}</li>)}
            </ul>
          </>
        )}
      </section>

      {status === "NOT_STARTED" && (
        <form action={startProject.bind(null, projectId)}>
          <button className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-600">Start project</button>
        </form>
      )}
      {(status === "IN_PROGRESS" || status === "CHANGES_REQUESTED") && (
        <SubmitForm projectId={projectId} resubmit={status === "CHANGES_REQUESTED"} />
      )}
      {status === "SUBMITTED" && <p className="rounded-xl bg-amber-50 p-4 text-sm">Submitted — waiting for a trainer to pick it up.</p>}
      {status === "UNDER_REVIEW" && <p className="rounded-xl bg-purple-50 p-4 text-sm">A trainer is reviewing your submission.</p>}
      {status === "APPROVED" && <p className="rounded-xl bg-green-50 p-4 text-sm">🎉 Approved. Great work!</p>}

      {sp && sp.submissions.length > 0 && <SubmissionHistory submissions={sp.submissions} />}
    </div>
  );
}
