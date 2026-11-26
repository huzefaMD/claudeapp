import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getTrainer, trainerCanReview } from "@/lib/trainer";
import { fmtDateTime } from "@/lib/format";
import { GradeForm } from "./grade-form";

export default async function GradePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const trainer = await getTrainer();
  const sub = await db.assignmentSubmission.findUnique({
    where: { id },
    include: { assignment: true, student: { select: { name: true } } },
  });
  if (!sub || !(await trainerCanReview(trainer.id, sub.studentId, sub.assignment.courseId))) notFound();
  const late = sub.assignment.dueAt && sub.submittedAt > sub.assignment.dueAt;

  return (
    <div className="space-y-6">
      <Link href="/trainer/assignments" className="text-sm text-brand-600 hover:underline">← Assignments</Link>
      <header>
        <h1 className="text-2xl font-bold">{sub.assignment.title}</h1>
        <p className="text-sm text-foreground/70">
          {sub.student.name} · submitted {fmtDateTime(sub.submittedAt)}
          {late && <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800">Late</span>}
        </p>
      </header>
      <section className="whitespace-pre-wrap rounded-xl border border-black/10 bg-surface p-5 text-sm">{sub.assignment.instructions}</section>
      <section className="space-y-2 rounded-xl border border-black/10 bg-surface p-5" aria-label="Student answer">
        <h2 className="font-semibold">Student&apos;s answer</h2>
        {sub.answer ? <p className="whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm">{sub.answer}</p> : <p className="text-sm text-foreground/70">No written answer.</p>}
        {sub.fileKey && <p className="text-sm">File: <a className="text-brand-600 underline" href={`/api/assignment-files/${sub.id}`}>{sub.fileName}</a></p>}
      </section>
      {sub.gradedAt ? (
        <p className="rounded-xl bg-surface p-4 text-sm">Already graded: {sub.score}/{sub.assignment.maxScore}.</p>
      ) : (
        <GradeForm submissionId={sub.id} version={sub.submittedAt.getTime()} maxScore={sub.assignment.maxScore} />
      )}
    </div>
  );
}
