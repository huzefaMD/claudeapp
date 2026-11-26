"use client";

import { useActionState } from "react";
import { submitReview, type ReviewState } from "./actions";

const input = "w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm outline-none focus:border-brand";

export function ReviewForm({ studentProjectId }: { studentProjectId: string }) {
  const [state, action, pending] = useActionState<ReviewState, FormData>(submitReview, undefined);
  return (
    <form action={action} className="space-y-4 rounded-xl border border-black/10 bg-surface p-5">
      <h2 className="text-lg font-semibold">Your review</h2>
      <input type="hidden" name="studentProjectId" value={studentProjectId} />
      <fieldset className="flex gap-6 text-sm">
        <legend className="sr-only">Decision</legend>
        <label className="flex items-center gap-2"><input type="radio" name="decision" value="APPROVED" defaultChecked={state?.values?.decision === "APPROVED"} required /> Approve</label>
        <label className="flex items-center gap-2"><input type="radio" name="decision" value="CHANGES_REQUESTED" defaultChecked={state?.values?.decision === "CHANGES_REQUESTED"} /> Request changes</label>
      </fieldset>
      <label className="block text-sm">Score (0–100, optional)
        <input name="score" type="number" defaultValue={state?.values?.score} min={0} max={100} className={`${input} max-w-32`} />
      </label>
      <label className="block text-sm">Feedback
        <textarea name="feedback" defaultValue={state?.values?.feedback} rows={5} maxLength={5000} className={input} />
      </label>
      {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      <button disabled={pending} className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60">
        {pending ? "Saving…" : "Submit review"}
      </button>
    </form>
  );
}
