import Link from "next/link";
import { getTrainer, getTrainerBatches } from "@/lib/trainer";

export default async function BatchesPage() {
  const user = await getTrainer();
  const batches = await getTrainerBatches(user.id);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">My batches</h1>
      {batches.length === 0 ? (
        <p className="rounded-xl bg-surface p-6 text-foreground/70">You aren&apos;t assigned to any batch yet.</p>
      ) : (
        <ul className="space-y-3">
          {batches.map((b) => (
            <li key={b.id}>
              <Link href={`/trainer/batches/${b.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 bg-surface p-4 hover:border-brand">
                <div>
                  <p className="font-semibold">{b.name}</p>
                  <p className="text-sm text-foreground/60">{b.course.title}</p>
                </div>
                <p className="text-sm text-foreground/70">{b._count.enrollments} students · {b.status.toLowerCase()}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
