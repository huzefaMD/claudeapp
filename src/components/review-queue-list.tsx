import Link from "next/link";
import { StatusBadge } from "@/components/ui/status-badge";
import { fmtDateTime } from "@/lib/format";
import type { getReviewQueue } from "@/lib/trainer";

export function ReviewQueueList({ queue }: { queue: Awaited<ReturnType<typeof getReviewQueue>> }) {
  return (
    <ul className="space-y-3">
      {queue.map((q) => (
        <li key={q.id}>
          <Link href={`/trainer/reviews/${q.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 bg-surface p-4 hover:border-brand">
            <div>
              <p className="font-semibold">{q.project.title}</p>
              <p className="text-sm text-foreground/70">
                {q.student.name} · {q.enrollment?.batch?.name} · v{q.submissions[0]?.version}
                {q.submissions[0] && ` · ${fmtDateTime(q.submissions[0].submittedAt)}`}
              </p>
            </div>
            <StatusBadge status={q.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
