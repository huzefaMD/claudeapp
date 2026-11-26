import Link from "next/link";
import { getProgressRows, summarize, type Summary } from "@/lib/reports";

function SummaryTable({ title, rows, exportParam }: { title: string; rows: Summary[]; exportParam: "courseId" | "batchId" }) {
  return (
    <section className="space-y-3" aria-label={title}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="rounded-xl bg-surface p-5 text-sm text-foreground/70">No enrollments yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-black/10 bg-surface">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{title}</caption>
            <thead className="border-b border-black/10 text-foreground/70">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">{exportParam === "courseId" ? "Course" : "Batch"}</th>
                <th scope="col" className="px-4 py-3 font-medium">Enrolled</th>
                <th scope="col" className="px-4 py-3 font-medium">Certified</th>
                <th scope="col" className="px-4 py-3 font-medium">Avg lessons</th>
                <th scope="col" className="px-4 py-3 font-medium">Projects approved</th>
                <th scope="col" className="px-4 py-3 font-medium">Avg assignment</th>
                <th scope="col" className="px-4 py-3 font-medium"><span className="sr-only">Export</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5">
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="px-4 py-3 font-medium">
                    {r.label}
                    {r.sublabel && <span className="block text-xs font-normal text-foreground/70">{r.sublabel}</span>}
                  </th>
                  <td className="px-4 py-3">{r.enrolled}</td>
                  <td className="px-4 py-3">{r.completed} ({Math.round((100 * r.completed) / r.enrolled)}%)</td>
                  <td className="px-4 py-3">{r.avgLessonPct}%</td>
                  <td className="px-4 py-3">{r.projectsApproved}/{r.projectsPossible}</td>
                  <td className="px-4 py-3">{r.avgAssignmentPct === null ? "—" : `${r.avgAssignmentPct}%`}</td>
                  <td className="px-4 py-3">
                    <a className="text-brand-600 hover:underline" href={`/admin/reports/export?${exportParam}=${r.id}`}>
                      CSV<span className="sr-only"> for {r.label}</span>
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default async function ReportsPage() {
  const rows = await getProgressRows();
  const active = rows.filter((r) => r.enrollmentStatus !== "DROPPED").length;
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Reports</h1>
          <p className="mt-1 text-foreground/70">{active} active enrollment{active === 1 ? "" : "s"}. Dropped enrollments are excluded from the summaries but included in the CSV.</p>
        </div>
        <Link href="/admin/reports/export" prefetch={false} className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-600">
          Download all students (CSV)
        </Link>
      </div>
      <SummaryTable title="By course" rows={summarize(rows, "course")} exportParam="courseId" />
      <SummaryTable title="By batch" rows={summarize(rows, "batch")} exportParam="batchId" />
    </div>
  );
}
