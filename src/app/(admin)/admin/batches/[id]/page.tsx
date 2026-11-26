import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { ActionForm } from "@/components/ui/action-form";
import { dangerBtn, fieldClass, ghostBtn } from "@/components/ui/styles";
import { addTrainer, deleteBatch, enrollStudent, removeEnrollment, removeTrainer, updateBatch } from "../actions";

const card = "rounded-xl border border-black/10 bg-surface p-5";
const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? "";

export default async function BatchAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const batch = await db.batch.findUnique({
    where: { id },
    include: {
      course: { select: { id: true, title: true } },
      trainers: { include: { trainer: { select: { id: true, name: true, email: true } } } },
      enrollments: { where: { status: { not: "DROPPED" } }, orderBy: { student: { name: "asc" } }, include: { student: { select: { name: true, email: true } } } },
    },
  });
  if (!batch) notFound();

  const [trainerOptions, studentOptions] = await Promise.all([
    db.user.findMany({
      where: { role: "TRAINER", status: "ACTIVE", NOT: { trainerBatches: { some: { batchId: id } } } },
      orderBy: { name: "asc" }, select: { id: true, name: true },
    }),
    db.user.findMany({
      where: { role: "STUDENT", status: "ACTIVE", NOT: { enrollments: { some: { courseId: batch.course.id, status: { not: "DROPPED" } } } } },
      orderBy: { name: "asc" }, select: { id: true, name: true, email: true },
    }),
  ]);

  return (
    <div className="space-y-8">
      <Link href="/admin/batches" className="text-sm text-brand-600 hover:underline">← Batches</Link>
      <header>
        <h1 className="text-2xl font-bold">{batch.name}</h1>
        <p className="text-sm text-foreground/70">{batch.course.title}</p>
      </header>

      <section className={card} aria-label="Batch details">
        <h2 className="mb-3 font-semibold">Details</h2>
        <ActionForm action={updateBatch.bind(null, batch.id)} submitLabel="Save batch" resetOnSuccess={false} className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Name<input name="name" required defaultValue={batch.name} className={fieldClass} /></label>
          <label className="text-sm">Status
            <select name="status" defaultValue={batch.status} className={fieldClass}><option>UPCOMING</option><option>RUNNING</option><option>FINISHED</option></select>
          </label>
          <label className="text-sm">Start date<input name="startDate" type="date" defaultValue={day(batch.startDate)} className={fieldClass} /></label>
          <label className="text-sm">End date<input name="endDate" type="date" defaultValue={day(batch.endDate)} className={fieldClass} /></label>
        </ActionForm>
      </section>

      <section className={`${card} space-y-4`} aria-label="Trainers">
        <h2 className="font-semibold">Trainers</h2>
        {batch.trainers.length === 0 ? <p className="text-sm text-foreground/70">No trainer assigned.</p> : (
          <ul className="space-y-2">
            {batch.trainers.map((t) => (
              <li key={t.trainerId} className="flex items-center justify-between gap-3 text-sm">
                <span>{t.trainer.name} <span className="text-foreground/70">{t.trainer.email}</span></span>
                <ActionForm action={removeTrainer.bind(null, batch.id, t.trainerId)} submitLabel="Remove" buttonClassName={`${dangerBtn} px-2 py-1 text-xs`} confirmMessage={`Remove ${t.trainer.name} from this batch?`} />
              </li>
            ))}
          </ul>
        )}
        {trainerOptions.length > 0 && (
          <ActionForm action={addTrainer.bind(null, batch.id)} submitLabel="Assign trainer" buttonClassName={ghostBtn} className="flex items-end gap-2">
            <select name="trainerId" required aria-label="Trainer" className={`${fieldClass} w-64`}>{trainerOptions.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          </ActionForm>
        )}
      </section>

      <section className={`${card} space-y-4`} aria-label="Students">
        <h2 className="font-semibold">Students ({batch.enrollments.length})</h2>
        {batch.enrollments.length === 0 ? <p className="text-sm text-foreground/70">No students enrolled.</p> : (
          <ul className="space-y-2">
            {batch.enrollments.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 text-sm">
                <span>{e.student.name} <span className="text-foreground/70">{e.student.email}</span></span>
                <ActionForm action={removeEnrollment.bind(null, e.id)} submitLabel="Remove" buttonClassName={`${dangerBtn} px-2 py-1 text-xs`} confirmMessage={`Remove ${e.student.name} from the course? Their progress is kept.`} />
              </li>
            ))}
          </ul>
        )}
        {studentOptions.length > 0 ? (
          <ActionForm action={enrollStudent.bind(null, batch.id)} submitLabel="Enroll student" buttonClassName={ghostBtn} className="flex items-end gap-2">
            <select name="studentId" required aria-label="Student" className={`${fieldClass} w-72`}>{studentOptions.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.email})</option>)}</select>
          </ActionForm>
        ) : <p className="text-sm text-foreground/70">All active students are already enrolled in this course.</p>}
      </section>

      <section className={`${card} border-red-200`} aria-label="Danger zone">
        <h2 className="mb-2 font-semibold text-red-800">Danger zone</h2>
        <p className="mb-3 text-sm text-foreground/70">A batch can only be deleted while it has no enrollments. Otherwise mark it Finished.</p>
        <ActionForm action={deleteBatch.bind(null, batch.id)} submitLabel="Delete batch" buttonClassName={dangerBtn} confirmMessage={`Delete "${batch.name}"?`} />
      </section>
    </div>
  );
}
