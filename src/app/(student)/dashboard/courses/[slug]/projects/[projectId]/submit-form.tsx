"use client";

import { useActionState } from "react";
import { submitProject, type FormState } from "./actions";

const input = "w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm outline-none focus:border-brand";

export function SubmitForm({ projectId, resubmit }: { projectId: string; resubmit: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(submitProject, undefined);
  return (
    <form action={action} className="space-y-4 rounded-xl border border-black/10 bg-surface p-5">
      <h2 className="text-lg font-semibold">{resubmit ? "Resubmit your project" : "Submit your project"}</h2>
      <input type="hidden" name="projectId" value={projectId} />
      <label className="block text-sm">Repository URL
        <input name="repoUrl" type="url" defaultValue={state?.values?.repoUrl} placeholder="https://github.com/you/project" className={input} />
      </label>
      <label className="block text-sm">Live demo URL (optional)
        <input name="demoUrl" type="url" defaultValue={state?.values?.demoUrl} placeholder="https://" className={input} />
      </label>
      <label className="block text-sm">Notes for your reviewer
        <textarea name="notes" defaultValue={state?.values?.notes} rows={4} maxLength={5000} className={input} />
      </label>
      <label className="block text-sm">Files (up to 5, 5 MB each: zip, pdf, png, jpg, txt, md, json, yml, tf)
        <input name="files" type="file" multiple className="mt-1 block w-full text-sm" />
      </label>
      {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      <button disabled={pending} className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60">
        {pending ? "Submitting…" : resubmit ? "Resubmit for review" : "Submit for review"}
      </button>
    </form>
  );
}
