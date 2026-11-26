import Link from "next/link";
import { countTrainerStudents, getAssignmentQueue, getReviewQueue, getTrainer, getTrainerBatches } from "@/lib/trainer";
import { NotificationPanel } from "@/components/notification-panel";
import { ReviewQueueList } from "@/components/review-queue-list";

function Stat({ label, value, href }: { label: string; value: number; href?: string }) {
  const body = (
    <div className="rounded-xl border border-black/10 bg-surface p-4">
      <p className="text-3xl font-bold">{value}</p>
      <p className="text-sm text-foreground/70">{label}</p>
    </div>
  );
  return href ? <Link href={href} className="block hover:[&>div]:border-brand">{body}</Link> : body;
}

export default async function TrainerOverview() {
  const user = await getTrainer();
  const [queue, assignments, batches, students] = await Promise.all([
    getReviewQueue(user.id),
    getAssignmentQueue(user.id),
    getTrainerBatches(user.id),
    countTrainerStudents(user.id),
  ]);

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Welcome, {user.name}</h1>

      <section aria-label="Summary" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Projects to review" value={queue.length} href="/trainer/reviews" />
        <Stat label="Assignments to grade" value={assignments.length} href="/trainer/assignments" />
        <Stat label="Batches" value={batches.length} href="/trainer/batches" />
        <Stat label="Students" value={students} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-8">
          <section aria-labelledby="queue-h" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="queue-h" className="text-lg font-semibold">Next to review</h2>
              {queue.length > 5 && <Link href="/trainer/reviews" className="text-sm text-brand-600 hover:underline">View all {queue.length}</Link>}
            </div>
            {queue.length === 0 ? (
              <p className="rounded-xl bg-surface p-5 text-sm text-foreground/70">Nothing to review right now.</p>
            ) : (
              <ReviewQueueList queue={queue.slice(0, 5)} />
            )}
          </section>

          <section aria-labelledby="batches-h" className="space-y-3">
            <h2 id="batches-h" className="text-lg font-semibold">My batches</h2>
            {batches.length === 0 ? (
              <p className="rounded-xl bg-surface p-5 text-sm text-foreground/70">You aren&apos;t assigned to any batch yet.</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {batches.map((b) => (
                  <li key={b.id}>
                    <Link href={`/trainer/batches/${b.id}`} className="block rounded-xl border border-black/10 bg-surface p-4 hover:border-brand">
                      <p className="font-semibold">{b.name}</p>
                      <p className="text-sm text-foreground/70">{b.course.title}</p>
                      <p className="mt-1 text-sm text-foreground/70">{b._count.enrollments} students · {b.status.toLowerCase()}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <NotificationPanel userId={user.id} />
      </div>
    </div>
  );
}
