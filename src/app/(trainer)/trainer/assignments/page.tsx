import Link from "next/link";
import { getAssignmentQueue, getTrainer } from "@/lib/trainer";
import { fmtDateTime } from "@/lib/format";

export default async function AssignmentQueuePage() {
  const user = await getTrainer();
  const queue = await getAssignmentQueue(user.id);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Assignments to grade</h1>
        <p className="mt-1 text-foreground/70">{queue.length} submission{queue.length === 1 ? "" : "s"} waiting</p>
      </div>
      {queue.length === 0 ? (
        <p className="rounded-xl bg-surface p-6 text-foreground/70">Nothing to grade right now.</p>
      ) : (
        <ul className="space-y-3">
          {queue.map((q) => {
            const late = q.assignment.dueAt && q.submittedAt > q.assignment.dueAt;
            return (
              <li key={q.id}>
                <Link href={`/trainer/assignments/${q.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 bg-surface p-4 hover:border-brand">
                  <div>
                    <p className="font-semibold">{q.assignment.title}</p>
                    <p className="text-sm text-foreground/70">{q.student.name} · {q.enrollment?.batch?.name} · {fmtDateTime(q.submittedAt)}</p>
                  </div>
                  {late && <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-800">Late</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
