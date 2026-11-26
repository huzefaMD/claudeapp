import Link from "next/link";
import { notFound } from "next/navigation";
import { getCourseForStudent, getStudent } from "@/lib/student";
import { setLessonComplete } from "./actions";

export default async function LessonPage({
  params,
}: {
  params: Promise<{ slug: string; lessonId: string }>;
}) {
  const { slug, lessonId } = await params;
  const user = await getStudent();
  const c = await getCourseForStudent(user.id, slug);

  const idx = c.flat.findIndex((l) => l.id === lessonId);
  if (idx === -1) notFound();
  const lesson = c.flat[idx];
  const prev = c.flat[idx - 1];
  const next = c.flat[idx + 1];
  const isDone = c.done.has(lesson.id);
  const base = `/dashboard/courses/${slug}`;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
      <article className="space-y-6">
        <Link href={base} className="text-sm text-brand-600 hover:underline">← {c.course.title}</Link>
        <header>
          <p className="text-sm text-foreground/70">{lesson.moduleTitle}</p>
          <h1 className="text-2xl font-bold">{lesson.title}</h1>
        </header>

        {lesson.type === "VIDEO" && (
          lesson.videoUrl ? (
            <iframe src={lesson.videoUrl} title={lesson.title} allowFullScreen className="aspect-video w-full rounded-xl bg-black" />
          ) : (
            <div className="grid aspect-video place-items-center rounded-xl bg-navy-900 text-white/60">Video coming soon</div>
          )
        )}
        <div className="whitespace-pre-wrap rounded-xl bg-surface p-6 leading-relaxed">
          {lesson.content ?? "No written notes for this lesson."}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <form action={setLessonComplete.bind(null, lesson.id, !isDone)}>
            <button
              className={
                isDone
                  ? "rounded-lg bg-muted px-4 py-2 text-sm hover:bg-black/10"
                  : "rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-600"
              }
            >
              {isDone ? "✓ Completed (undo)" : "Mark as complete"}
            </button>
          </form>
          {prev && <Link href={`${base}/lessons/${prev.id}`} className="text-sm hover:underline">← Previous</Link>}
          {next && <Link href={`${base}/lessons/${next.id}`} className="text-sm font-medium text-brand-600 hover:underline">Next lesson →</Link>}
        </div>
      </article>

      <aside aria-label="Course progress" className="h-fit space-y-2 rounded-xl border border-black/10 bg-surface p-4">
        <p className="text-sm font-semibold">{c.completed}/{c.total} complete ({c.percent}%)</p>
        <ol className="space-y-1 text-sm">
          {c.flat.map((l) => (
            <li key={l.id}>
              <Link
                href={`${base}/lessons/${l.id}`}
                aria-current={l.id === lesson.id ? "page" : undefined}
                className={`flex gap-2 rounded px-2 py-1 hover:bg-muted ${l.id === lesson.id ? "bg-muted font-medium" : ""}`}
              >
                <span aria-hidden className={c.done.has(l.id) ? "text-green-600" : "text-foreground/30"}>{c.done.has(l.id) ? "●" : "○"}</span>
                {l.title}
              </Link>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}
