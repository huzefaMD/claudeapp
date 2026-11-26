import { db } from "@/lib/db";
import { getStudent } from "@/lib/student";
import { fmtDateTime } from "@/lib/format";

export default async function StudentAnnouncements() {
  const user = await getStudent();
  const enrollments = await db.enrollment.findMany({
    where: { studentId: user.id, status: { not: "DROPPED" }, batchId: { not: null } },
    select: { batchId: true },
  });
  const batchIds = enrollments.map((e) => e.batchId!).filter(Boolean);
  const items = await db.announcement.findMany({
    where: { OR: [{ batchId: null }, { batchId: { in: batchIds } }] },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { author: { select: { name: true } }, batch: { select: { name: true } } },
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Announcements</h1>
      {items.length === 0 ? (
        <p className="rounded-xl bg-surface p-6 text-foreground/70">No announcements yet.</p>
      ) : (
        <ul className="space-y-4">
          {items.map((a) => (
            <li key={a.id} className="space-y-2 rounded-xl border border-black/10 bg-surface p-5">
              <h2 className="font-semibold">{a.title}</h2>
              <p className="whitespace-pre-wrap text-sm">{a.body}</p>
              <p className="text-xs text-foreground/50">{a.author.name} · {a.batch ? a.batch.name : "Everyone"} · {fmtDateTime(a.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
