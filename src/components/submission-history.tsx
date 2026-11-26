import type { Review, Submission, SubmissionFile } from "@prisma/client";

type Sub = Submission & {
  files: SubmissionFile[];
  reviews: (Review & { reviewer: { name: string } })[];
};

export function SubmissionHistory({ submissions }: { submissions: Sub[] }) {
  return (
    <section className="space-y-4" aria-label="Submission history">
      <h2 className="text-lg font-semibold">Submission history</h2>
      {submissions.map((s) => (
        <div key={s.id} className="space-y-3 rounded-xl border border-black/10 bg-surface p-5">
          <p className="text-sm font-semibold">
            Version {s.version} <span className="font-normal text-foreground/70">· {s.submittedAt.toISOString().slice(0, 16).replace("T", " ")} UTC</span>
          </p>
          <ul className="space-y-1 text-sm">
            {s.repoUrl && <li>Repo: <a className="text-brand-600 underline" href={s.repoUrl} target="_blank" rel="noopener noreferrer">{s.repoUrl}</a></li>}
            {s.demoUrl && <li>Demo: <a className="text-brand-600 underline" href={s.demoUrl} target="_blank" rel="noopener noreferrer">{s.demoUrl}</a></li>}
            {s.files.map((f) => (
              <li key={f.id}>File: <a className="text-brand-600 underline" href={`/api/files/${f.id}`}>{f.fileName}</a> <span className="text-foreground/70">({Math.ceil(f.sizeBytes / 1024)} KB)</span></li>
            ))}
          </ul>
          {s.notes && <p className="whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm">{s.notes}</p>}
          {s.reviews.map((r) => (
            <div key={r.id} className={`rounded-lg p-3 text-sm ${r.decision === "APPROVED" ? "bg-green-50" : "bg-red-50"}`}>
              <p className="font-medium">
                {r.reviewer.name}: {r.decision === "APPROVED" ? "Approved" : "Changes requested"}
                {r.score != null && ` · ${r.score}/100`}
              </p>
              {r.feedback && <p className="mt-1 whitespace-pre-wrap">{r.feedback}</p>}
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
