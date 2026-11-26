import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { ActionForm } from "@/components/ui/action-form";
import { dangerBtn, fieldClass, ghostBtn } from "@/components/ui/styles";
import { deleteCourse } from "../actions";
import {
  addAssignment, addLesson, addModule, addProject, deleteAssignment, deleteLesson, deleteModule, deleteProject,
  moveLesson, moveModule, renameModule, updateAssignment, updateCourse, updateLesson, updateProject,
} from "./actions";

const card = "rounded-xl border border-black/10 bg-surface p-5";
const small = "px-2 py-1 text-xs";

function LessonFields({ l }: { l?: { title: string; type: string; durationMin: number; videoUrl: string | null; content: string | null } }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="text-sm sm:col-span-2">Title<input name="title" required defaultValue={l?.title} maxLength={150} className={fieldClass} /></label>
      <label className="text-sm">Type
        <select name="type" defaultValue={l?.type ?? "VIDEO"} className={fieldClass}><option>VIDEO</option><option>ARTICLE</option><option>LAB</option><option>QUIZ</option></select>
      </label>
      <label className="text-sm">Minutes<input name="durationMin" type="number" min={0} max={1000} defaultValue={l?.durationMin ?? 10} className={fieldClass} /></label>
      <label className="text-sm sm:col-span-2">Video URL (optional)<input name="videoUrl" type="url" defaultValue={l?.videoUrl ?? ""} className={fieldClass} /></label>
      <label className="text-sm sm:col-span-3">Notes / content<textarea name="content" rows={4} defaultValue={l?.content ?? ""} className={fieldClass} /></label>
    </div>
  );
}

export default async function CourseEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const course = await db.course.findUnique({
    where: { id },
    include: {
      modules: { orderBy: { position: "asc" }, include: { lessons: { orderBy: { position: "asc" } } } },
      projects: { orderBy: { position: "asc" } },
      assignments: { orderBy: { title: "asc" } },
    },
  });
  if (!course) notFound();

  return (
    <div className="space-y-8">
      <Link href="/admin/courses" className="text-sm text-brand-600 hover:underline">← Courses</Link>
      <h1 className="text-2xl font-bold">{course.title}</h1>

      <section className={card} aria-label="Course details">
        <h2 className="mb-3 font-semibold">Details</h2>
        <ActionForm action={updateCourse.bind(null, course.id)} submitLabel="Save course" resetOnSuccess={false} className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm sm:col-span-3">Title<input name="title" required defaultValue={course.title} className={fieldClass} /></label>
          <label className="text-sm sm:col-span-3">Summary<textarea name="summary" required rows={2} defaultValue={course.summary} className={fieldClass} /></label>
          <label className="text-sm sm:col-span-3">Description<textarea name="description" rows={4} defaultValue={course.description ?? ""} className={fieldClass} /></label>
          <label className="text-sm">Level
            <select name="level" defaultValue={course.level} className={fieldClass}><option>BEGINNER</option><option>INTERMEDIATE</option><option>ADVANCED</option></select>
          </label>
          <label className="text-sm">Status
            <select name="status" defaultValue={course.status} className={fieldClass}><option>DRAFT</option><option>PUBLISHED</option><option>ARCHIVED</option></select>
          </label>
          <label className="text-sm">Duration (hours)<input name="durationHrs" type="number" min={0} defaultValue={course.durationHrs} className={fieldClass} /></label>
        </ActionForm>
      </section>

      <section className="space-y-4" aria-label="Curriculum">
        <h2 className="text-lg font-semibold">Curriculum</h2>
        {course.modules.map((m, mi) => (
          <div key={m.id} className={`${card} space-y-4`}>
            <div className="flex flex-wrap items-end gap-3">
              <ActionForm action={renameModule.bind(null, m.id)} submitLabel="Rename" buttonClassName={`${ghostBtn} ${small}`} resetOnSuccess={false} className="flex items-end gap-2">
                <input name="title" required defaultValue={m.title} aria-label="Module title" className={`${fieldClass} w-64 font-semibold`} />
              </ActionForm>
              <ActionForm action={moveModule.bind(null, m.id, "up")} submitLabel="↑" buttonClassName={`${ghostBtn} ${small}`} />
              <ActionForm action={moveModule.bind(null, m.id, "down")} submitLabel="↓" buttonClassName={`${ghostBtn} ${small}`} />
              <ActionForm action={deleteModule.bind(null, m.id)} submitLabel="Delete module" buttonClassName={`${dangerBtn} ${small}`}
                confirmMessage={`Delete "${m.title}" and its ${m.lessons.length} lesson(s)? Student progress on them is lost.`} />
              <span className="text-xs text-foreground/70">Module {mi + 1}</span>
            </div>

            <ul className="space-y-2">
              {m.lessons.map((l) => (
                <li key={l.id} className="rounded-lg border border-black/10">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span>{l.title} <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs uppercase text-foreground/70">{l.type}</span></span>
                      <span className="text-foreground/70">{l.durationMin} min</span>
                    </summary>
                    <div className="space-y-3 border-t border-black/10 p-3">
                      <ActionForm action={updateLesson.bind(null, l.id)} submitLabel="Save lesson" resetOnSuccess={false}><LessonFields l={l} /></ActionForm>
                      <div className="flex gap-2">
                        <ActionForm action={moveLesson.bind(null, l.id, "up")} submitLabel="↑ Move up" buttonClassName={`${ghostBtn} ${small}`} />
                        <ActionForm action={moveLesson.bind(null, l.id, "down")} submitLabel="↓ Move down" buttonClassName={`${ghostBtn} ${small}`} />
                        <ActionForm action={deleteLesson.bind(null, l.id)} submitLabel="Delete lesson" buttonClassName={`${dangerBtn} ${small}`} confirmMessage={`Delete lesson "${l.title}"?`} />
                      </div>
                    </div>
                  </details>
                </li>
              ))}
            </ul>

            <details className="rounded-lg bg-muted/60">
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-brand-600">+ Add lesson</summary>
              <div className="p-3"><ActionForm action={addLesson.bind(null, m.id)} submitLabel="Add lesson"><LessonFields /></ActionForm></div>
            </details>
          </div>
        ))}
        <div className={card}>
          <ActionForm action={addModule.bind(null, course.id)} submitLabel="Add module" className="flex flex-wrap items-end gap-3">
            <label className="text-sm">New module title<input name="title" required maxLength={120} className={`${fieldClass} w-72`} /></label>
          </ActionForm>
        </div>
      </section>

      <section className="space-y-4" aria-label="Projects">
        <h2 className="text-lg font-semibold">Projects</h2>
        {course.projects.map((p) => (
          <details key={p.id} className={card}>
            <summary className="cursor-pointer font-medium">{p.title}</summary>
            <div className="mt-3 space-y-3">
              <ActionForm action={updateProject.bind(null, p.id)} submitLabel="Save project" resetOnSuccess={false} className="grid gap-3">
                <label className="text-sm">Title<input name="title" required defaultValue={p.title} className={fieldClass} /></label>
                <label className="text-sm">Brief<textarea name="brief" required rows={3} defaultValue={p.brief} className={fieldClass} /></label>
                <label className="text-sm">Requirements (one per line)<textarea name="requirements" rows={4} defaultValue={p.requirements.join("\n")} className={fieldClass} /></label>
                <label className="text-sm">Due in days (optional)<input name="dueInDays" type="number" min={1} max={365} defaultValue={p.dueInDays ?? ""} className={`${fieldClass} max-w-32`} /></label>
              </ActionForm>
              <ActionForm action={deleteProject.bind(null, p.id)} submitLabel="Delete project" buttonClassName={dangerBtn} confirmMessage={`Delete project "${p.title}"?`} />
            </div>
          </details>
        ))}
        <details className={card}>
          <summary className="cursor-pointer text-sm font-medium text-brand-600">+ Add project</summary>
          <ActionForm action={addProject.bind(null, course.id)} submitLabel="Add project" className="mt-3 grid gap-3">
            <label className="text-sm">Title<input name="title" required className={fieldClass} /></label>
            <label className="text-sm">Brief<textarea name="brief" required rows={3} className={fieldClass} /></label>
            <label className="text-sm">Requirements (one per line)<textarea name="requirements" rows={4} className={fieldClass} /></label>
            <label className="text-sm">Due in days (optional)<input name="dueInDays" type="number" min={1} max={365} className={`${fieldClass} max-w-32`} /></label>
          </ActionForm>
        </details>
      </section>

      <section className="space-y-4" aria-label="Assignments">
        <h2 className="text-lg font-semibold">Assignments</h2>
        {course.assignments.map((a) => (
          <details key={a.id} className={card}>
            <summary className="cursor-pointer font-medium">{a.title} <span className="text-sm font-normal text-foreground/70">· max {a.maxScore}</span></summary>
            <div className="mt-3 space-y-3">
              <ActionForm action={updateAssignment.bind(null, a.id)} submitLabel="Save assignment" resetOnSuccess={false} className="grid gap-3">
                <label className="text-sm">Title<input name="title" required defaultValue={a.title} className={fieldClass} /></label>
                <label className="text-sm">Instructions<textarea name="instructions" required rows={4} defaultValue={a.instructions} className={fieldClass} /></label>
                <div className="flex flex-wrap gap-3">
                  <label className="text-sm">Max score<input name="maxScore" type="number" min={1} max={1000} defaultValue={a.maxScore} className={`${fieldClass} w-28`} /></label>
                  <label className="text-sm">Due (UTC, optional)<input name="dueAt" type="datetime-local" defaultValue={a.dueAt?.toISOString().slice(0, 16) ?? ""} className={fieldClass} /></label>
                </div>
              </ActionForm>
              <ActionForm action={deleteAssignment.bind(null, a.id)} submitLabel="Delete assignment" buttonClassName={dangerBtn} confirmMessage={`Delete assignment "${a.title}"?`} />
            </div>
          </details>
        ))}
        <details className={card}>
          <summary className="cursor-pointer text-sm font-medium text-brand-600">+ Add assignment</summary>
          <ActionForm action={addAssignment.bind(null, course.id)} submitLabel="Add assignment" className="mt-3 grid gap-3">
            <label className="text-sm">Title<input name="title" required className={fieldClass} /></label>
            <label className="text-sm">Instructions<textarea name="instructions" required rows={4} className={fieldClass} /></label>
            <div className="flex flex-wrap gap-3">
              <label className="text-sm">Max score<input name="maxScore" type="number" min={1} max={1000} defaultValue={100} className={`${fieldClass} w-28`} /></label>
              <label className="text-sm">Due (UTC, optional)<input name="dueAt" type="datetime-local" className={fieldClass} /></label>
            </div>
          </ActionForm>
        </details>
      </section>

      <section className={`${card} border-red-200`} aria-label="Danger zone">
        <h2 className="mb-2 font-semibold text-red-800">Danger zone</h2>
        <p className="mb-3 text-sm text-foreground/70">Deleting is only possible while the course has no batches, enrollments or certificates. Otherwise set its status to Archived.</p>
        <ActionForm action={deleteCourse.bind(null, course.id)} submitLabel="Delete course" buttonClassName={dangerBtn} confirmMessage={`Permanently delete "${course.title}"?`} />
      </section>
    </div>
  );
}
