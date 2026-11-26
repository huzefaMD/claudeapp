import { db } from "@/lib/db";
import { trainerBatchIds } from "@/lib/guards";
import { getTrainer } from "@/lib/trainer";
import { fmtDateTime } from "@/lib/format";
import { ActionForm } from "@/components/ui/action-form";
import { dangerBtn, fieldClass } from "@/components/ui/styles";
import { deleteMyAnnouncement, postAnnouncement } from "./actions";

export default async function TrainerAnnouncements() {
  const user = await getTrainer();
  const batchIds = await trainerBatchIds(user.id);
  const [batches, items] = await Promise.all([
    db.batch.findMany({ where: { id: { in: batchIds } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.announcement.findMany({
      where: { OR: [{ batchId: { in: batchIds } }, { authorId: user.id }] },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { author: { select: { name: true } }, batch: { select: { name: true } } },
    }),
  ]);

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Announcements</h1>
      <section className="rounded-xl border border-black/10 bg-surface p-5" aria-label="New announcement">
        <h2 className="mb-3 font-semibold">Post to a batch</h2>
        {batches.length === 0 ? (
          <p className="text-sm text-foreground/70">You aren&apos;t assigned to any batch yet.</p>
        ) : (
          <ActionForm action={postAnnouncement} submitLabel="Send announcement" className="grid gap-3">
            <label className="text-sm">Batch
              <select name="batchId" required className={`${fieldClass} max-w-sm`}>{batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
            </label>
            <label className="text-sm">Title<input name="title" required minLength={3} maxLength={120} className={fieldClass} /></label>
            <label className="text-sm">Message<textarea name="body" required minLength={5} maxLength={5000} rows={4} className={fieldClass} /></label>
          </ActionForm>
        )}
      </section>

      <section className="space-y-3" aria-label="Recent announcements">
        <h2 className="text-lg font-semibold">Recent</h2>
        {items.length === 0 ? <p className="rounded-xl bg-surface p-5 text-sm text-foreground/70">Nothing posted yet.</p> : (
          <ul className="space-y-3">
            {items.map((a) => (
              <li key={a.id} className="space-y-2 rounded-xl border border-black/10 bg-surface p-5">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-semibold">{a.title}</h3>
                  {a.authorId === user.id && (
                    <ActionForm action={deleteMyAnnouncement.bind(null, a.id)} submitLabel="Delete" buttonClassName={`${dangerBtn} px-2 py-1 text-xs`} confirmMessage={`Delete "${a.title}"?`} />
                  )}
                </div>
                <p className="whitespace-pre-wrap text-sm">{a.body}</p>
                <p className="text-xs text-foreground/70">{a.author.name} · {a.batch?.name ?? "Everyone"} · {fmtDateTime(a.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
