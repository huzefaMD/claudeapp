import { db } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { ActionForm } from "@/components/ui/action-form";
import { dangerBtn, fieldClass } from "@/components/ui/styles";
import { deleteAnnouncement, postAnnouncement } from "./actions";

export default async function AdminAnnouncements() {
  const [batches, items] = await Promise.all([
    db.batch.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { author: { select: { name: true } }, batch: { select: { name: true } } } }),
  ]);
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Announcements</h1>
      <section className="rounded-xl border border-black/10 bg-surface p-5" aria-label="New announcement">
        <h2 className="mb-3 font-semibold">New announcement</h2>
        <ActionForm action={postAnnouncement} submitLabel="Send announcement" className="grid gap-3">
          <label className="text-sm">Audience
            <select name="batchId" defaultValue="" className={`${fieldClass} max-w-sm`}>
              <option value="">Everyone (all active students)</option>
              {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label className="text-sm">Title<input name="title" required minLength={3} maxLength={120} className={fieldClass} /></label>
          <label className="text-sm">Message<textarea name="body" required minLength={5} maxLength={5000} rows={4} className={fieldClass} /></label>
        </ActionForm>
      </section>
      <ul className="space-y-3" aria-label="All announcements">
        {items.map((a) => (
          <li key={a.id} className="space-y-2 rounded-xl border border-black/10 bg-surface p-5">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-semibold">{a.title}</h3>
              <ActionForm action={deleteAnnouncement.bind(null, a.id)} submitLabel="Delete" buttonClassName={`${dangerBtn} px-2 py-1 text-xs`} confirmMessage={`Delete "${a.title}"?`} />
            </div>
            <p className="whitespace-pre-wrap text-sm">{a.body}</p>
            <p className="text-xs text-foreground/70">{a.author.name} · {a.batch?.name ?? "Everyone"} · {fmtDateTime(a.createdAt)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
