import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getTrainer, trainerCanReview } from "@/lib/trainer";
import { StatusBadge } from "@/components/ui/status-badge";
import { SubmissionHistory } from "@/components/submission-history";
import { startReview } from "./actions";
import { ReviewForm } from "./review-form";

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const trainer = await getTrainer();
  const sp = await db.studentProject.findUnique({
    where: { id },
    include: {
      student: { select: { name: true, email: true } },
      project: { include: { course: { select: { title: true } } } },
      submissions: {
        orderBy: { version: "desc" },
        include: { files: true, reviews: { orderBy: { createdAt: "asc" }, include: { reviewer: { select: { name: true } } } } },
      },
    },
  });
  if (!sp || !(await trainerCanReview(trainer.id, sp.studentId, sp.project.courseId))) notFound();

  const reviewable = sp.status === "SUBMITTED" || sp.status === "UNDER_REVIEW";

  return (
    <div className="space-y-6">
      <Link href="/trainer" className="text-sm text-brand-600 hover:underline">← Review queue</Link>
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">{sp.project.title}</h1>
          <StatusBadge status={sp.status} />
        </div>
        <p className="text-sm text-foreground/70">{sp.student.name} · {sp.project.course.title}</p>
      </header>
      <section className="rounded-xl border border-black/10 bg-surface p-5 text-sm">
        <p>{sp.project.brief}</p>
        <ul className="mt-3 list-disc pl-5">{sp.project.requirements.map((r) => <li key={r}>{r}</li>)}</ul>
      </section>

      {sp.status === "SUBMITTED" && (
        <form action={startReview.bind(null, sp.id)}>
          <button className="rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-700">Start review</button>
        </form>
      )}
      {reviewable && <ReviewForm studentProjectId={sp.id} />}
      {!reviewable && <p className="rounded-xl bg-surface p-4 text-sm text-foreground/70">This submission isn&apos;t awaiting review.</p>}

      <SubmissionHistory submissions={sp.submissions} />
    </div>
  );
}
