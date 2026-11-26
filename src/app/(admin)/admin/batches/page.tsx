import Link from "next/link";
import { db } from "@/lib/db";
import { ActionForm } from "@/components/ui/action-form";
import { fieldClass } from "@/components/ui/styles";
import { createBatch } from "./actions";

export default async function BatchesPage() {
  const [batches, courses] = await Promise.all([
    db.batch.findMany({
      orderBy: [{ status: "asc" }, { startDate: "desc" }],
      include: {
        course: { select: { title: true } },
        trainers: { include: { trainer: { select: { name: true } } } },
        _count: { select: { enrollments: { where: { status: { not: "DROPPED" } } } } },
      },
    }),
    db.course.findMany({ where: { status: "PUBLISHED" }, orderBy: { title: "asc" }, select: { id: true, title: true } }),
  ]);

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Batches</h1>
      <section className="rounded-xl border border-black/10 bg-surface p-5" aria-label="New batch">
        <h2 className="mb-3 font-semibold">New batch</h2>
        {courses.length === 0 ? (
          <p className="text-sm text-foreground/70">Publish a course first — batches can only be created for published courses.</p>
        ) : (
          <ActionForm action={createBatch} submitLabel="Create batch" className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Course
              <select name="courseId" required className={fieldClass}>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
            </label>
            <label className="text-sm">Batch name<input name="name" required minLength={3} maxLength={100} className={fieldClass} /></label>
            <label className="text-sm">Start date<input name="startDate" type="date" className={fieldClass} /></label>
            <label className="text-sm">End date<input name="endDate" type="date" className={fieldClass} /></label>
          </ActionForm>
        )}
      </section>

      <ul className="space-y-3">
        {batches.map((b) => (
          <li key={b.id}>
            <Link href={`/admin/batches/${b.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 bg-surface p-4 hover:border-brand">
              <div>
                <p className="font-semibold">{b.name}</p>
                <p className="text-sm text-foreground/70">{b.course.title} · Trainers: {b.trainers.map((t) => t.trainer.name).join(", ") || "none"}</p>
              </div>
              <p className="text-sm text-foreground/70">{b._count.enrollments} students · {b.status.toLowerCase()}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
