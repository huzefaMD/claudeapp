"use client";

import { useActionState } from "react";
import { submitAssignment, type AssignState } from "./actions";

const input = "w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm outline-none focus:border-brand";

export function AssignmentForm({ assignmentId, existingAnswer, resubmit }: { assignmentId: string; existingAnswer: string; resubmit: boolean }) {
  const [state, action, pending] = useActionState<AssignState, FormData>(submitAssignment, undefined);
  return (
    <form action={action} className="space-y-4 rounded-xl border border-black/10 bg-surface p-5">
      <h2 className="text-lg font-semibold">{resubmit ? "Update your submission" : "Your submission"}</h2>
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <label className="block text-sm">Answer
        <textarea name="answer" rows={8} maxLength={10000} defaultValue={state?.values?.answer ?? existingAnswer} className={input} />
      </label>
      <label className="block text-sm">Attach a file (optional, 5 MB max)
        <input name="file" type="file" className="mt-1 block w-full text-sm" />
      </label>
      {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      {state?.ok && <p role="status" className="text-sm text-green-700">Saved. You can update it until it&apos;s graded.</p>}
      <button disabled={pending} className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60">
        {pending ? "Saving…" : resubmit ? "Update submission" : "Submit assignment"}
      </button>
    </form>
  );
}
