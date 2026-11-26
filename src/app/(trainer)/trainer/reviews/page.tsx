import { getReviewQueue, getTrainer } from "@/lib/trainer";
import { ReviewQueueList } from "@/components/review-queue-list";

export default async function ReviewsPage() {
  const user = await getTrainer();
  const queue = await getReviewQueue(user.id);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Project reviews</h1>
        <p className="mt-1 text-foreground/70">{queue.length} submission{queue.length === 1 ? "" : "s"} awaiting review</p>
      </div>
      {queue.length === 0 ? (
        <p className="rounded-xl bg-surface p-6 text-foreground/70">Nothing to review right now.</p>
      ) : (
        <ReviewQueueList queue={queue} />
      )}
    </div>
  );
}
