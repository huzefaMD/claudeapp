"use client";

import { useActionState } from "react";
import { submitGrade, type GradeState } from "./actions";

const input = "w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm outline-none focus:border-brand";

export function GradeForm({ submissionId, version, maxScore }: { submissionId: string; version: number; maxScore: number }) {
  const [state, action, pending] = useActionState<GradeState, FormData>(submitGrade, undefined);
  return (
    <form action={action} className="space-y-4 rounded-xl border border-black/10 bg-surface p-5">
      <h2 className="text-lg font-semibold">Grade</h2>
      <input type="hidden" name="submissionId" value={submissionId} />
      <input type="hidden" name="version" value={version} />
      <label className="block text-sm">Score (0–{maxScore})
        <input name="score" type="number" min={0} max={maxScore} required defaultValue={state?.values?.score} className={`${input} max-w-32`} />
      </label>
      <label className="block text-sm">Feedback (optional)
        <textarea name="feedback" rows={5} maxLength={5000} defaultValue={state?.values?.feedback} className={input} />
      </label>
      {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      <button disabled={pending} className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60">
        {pending ? "Saving…" : "Submit grade"}
      </button>
    </form>
  );
}
