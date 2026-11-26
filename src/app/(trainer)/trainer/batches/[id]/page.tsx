import Link from "next/link";
import { notFound } from "next/navigation";
import { getBatchDetail, getTrainer } from "@/lib/trainer";
import { ProgressBar } from "@/components/ui/progress-bar";
import { StatusBadge } from "@/components/ui/status-badge";
import { fmtDateTime } from "@/lib/format";

export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getTrainer();
  const d = await getBatchDetail(user.id, id);
  if (!d) notFound();
  const { batch, rows, totalLessons } = d;

  return (
    <div className="space-y-6">
      <Link href="/trainer/batches" className="text-sm text-brand-600 hover:underline">← Batches</Link>
      <header>
        <h1 className="text-2xl font-bold">{batch.name}</h1>
        <p className="text-sm text-foreground/70">
          {batch.course.title} · {batch.status.toLowerCase()} · Trainers: {batch.trainers.map((t) => t.trainer.name).join(", ")}
        </p>
      </header>

      {rows.length > 0 && (
        <a href={`/trainer/batches/${batch.id}/export`} className="inline-block rounded-lg bg-muted px-3 py-1.5 text-sm hover:bg-black/10">
          Download progress (CSV)
        </a>
      )}

      {rows.length === 0 ? (
        <p className="rounded-xl bg-surface p-6 text-foreground/70">No students enrolled in this batch yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-black/10 bg-surface">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Student progress for {batch.name}</caption>
            <thead className="border-b border-black/10 text-foreground/70">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Student</th>
                <th scope="col" className="px-4 py-3 font-medium">Lessons ({totalLessons})</th>
                <th scope="col" className="px-4 py-3 font-medium">Projects</th>
                <th scope="col" className="px-4 py-3 font-medium">Assignments</th>
                <th scope="col" className="px-4 py-3 font-medium">Last activity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5">
              {rows.map((r) => {
                return (
                  <tr key={r.student.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{r.student.name}</p>
                      <p className="text-xs text-foreground/70">{r.student.email}</p>
                    </td>
                    <td className="min-w-40 px-4 py-3">
                      <ProgressBar value={r.percent} label={`${r.student.name} lesson progress`} />
                      <p className="mt-1 text-xs text-foreground/70">{r.done}/{totalLessons} · {r.percent}%</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        {r.projects.map((p) => {
                          const reviewable = p.studentProjectId && (p.status === "SUBMITTED" || p.status === "UNDER_REVIEW");
                          return (
                            <span key={p.id} className="flex items-center gap-2">
                              <StatusBadge status={p.status} />
                              {reviewable && <Link href={`/trainer/reviews/${p.studentProjectId}`} className="text-xs text-brand-600 hover:underline">Review</Link>}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {r.ungradedAssignments > 0 ? (
                        <Link href="/trainer/assignments" className="text-brand-600 hover:underline">{r.ungradedAssignments} to grade</Link>
                      ) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      {r.lastActivity ? fmtDateTime(r.lastActivity) : "No activity"}
                      {r.inactive && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">Inactive 7d+</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
