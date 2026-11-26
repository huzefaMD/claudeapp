import Link from "next/link";
import { getMyCourses, getStudent } from "@/lib/student";
import { NotificationPanel } from "@/components/notification-panel";
import { ProgressBar } from "@/components/ui/progress-bar";

export default async function DashboardPage() {
  const user = await getStudent();
  const courses = await getMyCourses(user.id);
  const lessonsDone = courses.reduce((n, c) => n + c.completed, 0);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Welcome, {user.name}</h1>
        <p className="mt-1 text-foreground/70">
          {courses.length} course{courses.length === 1 ? "" : "s"} · {lessonsDone} lesson
          {lessonsDone === 1 ? "" : "s"} completed
        </p>
      </div>

      <NotificationPanel userId={user.id} />

      <section aria-labelledby="my-courses">
        <h2 id="my-courses" className="mb-3 text-lg font-semibold">My courses</h2>
        {courses.length === 0 ? (
          <p className="rounded-xl bg-surface p-6 text-foreground/70">
            You aren&apos;t enrolled in any course yet. Ask your admin to enroll you.
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {courses.map((c) => (
              <li key={c.course.id} className="space-y-3 rounded-xl border border-black/10 bg-surface p-5">
                <div>
                  <h3 className="font-semibold">{c.course.title}</h3>
                  <p className="text-sm text-foreground/70">
                    {c.course.level.toLowerCase()}
                    {c.enrollment.batch ? ` · ${c.enrollment.batch.name}` : ""}
                  </p>
                </div>
                <ProgressBar value={c.percent} label={`${c.course.title} progress`} />
                <p className="text-sm text-foreground/70">
                  {c.completed}/{c.total} lessons · {c.percent}%
                </p>
                <div className="flex gap-2">
                  {c.nextLessonId && (
                    <Link
                      href={`/dashboard/courses/${c.course.slug}/lessons/${c.nextLessonId}`}
                      className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-600"
                    >
                      {c.completed === 0 ? "Start" : c.percent === 100 ? "Review" : "Continue"}
                    </Link>
                  )}
                  <Link
                    href={`/dashboard/courses/${c.course.slug}`}
                    className="rounded-lg bg-muted px-3 py-1.5 text-sm hover:bg-black/10"
                  >
                    Course overview
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
