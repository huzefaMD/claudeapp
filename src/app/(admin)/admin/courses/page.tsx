import Link from "next/link";
import { db } from "@/lib/db";
import { ActionForm } from "@/components/ui/action-form";
import { fieldClass } from "@/components/ui/styles";
import { createCourse } from "./actions";

const STATUS_STYLE = { DRAFT: "bg-muted", PUBLISHED: "bg-green-100 text-green-800", ARCHIVED: "bg-amber-100 text-amber-800" } as const;

export default async function CoursesPage() {
  const courses = await db.course.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { modules: true, enrollments: true, batches: true } } },
  });

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Courses</h1>
      <section className="rounded-xl border border-black/10 bg-surface p-5" aria-label="New course">
        <h2 className="mb-3 font-semibold">New course</h2>
        <ActionForm action={createCourse} submitLabel="Create course" className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm sm:col-span-2">Title<input name="title" required minLength={3} maxLength={120} className={fieldClass} /></label>
          <label className="text-sm sm:col-span-2">Summary<textarea name="summary" required minLength={10} maxLength={300} rows={2} className={fieldClass} /></label>
          <label className="text-sm">Level
            <select name="level" defaultValue="BEGINNER" className={fieldClass}><option>BEGINNER</option><option>INTERMEDIATE</option><option>ADVANCED</option></select>
          </label>
        </ActionForm>
      </section>

      <ul className="space-y-3">
        {courses.map((c) => (
          <li key={c.id}>
            <Link href={`/admin/courses/${c.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 bg-surface p-4 hover:border-brand">
              <div>
                <p className="font-semibold">{c.title}</p>
                <p className="text-sm text-foreground/70">{c.level.toLowerCase()} · {c._count.modules} modules · {c._count.batches} batches · {c._count.enrollments} enrolled</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[c.status]}`}>{c.status.toLowerCase()}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
