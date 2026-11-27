"use client";

import { useActionState } from "react";
import { resetPassword, type ResetState } from "./actions";

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<ResetState, FormData>(resetPassword.bind(null, token), undefined);
  const input = "w-full rounded-lg border border-white/15 bg-navy-900 px-3 py-2 text-white outline-none focus:border-brand";
  return (
    <form action={action} className="w-full max-w-sm space-y-4 rounded-2xl bg-navy-800 p-8">
      <h1 className="text-2xl font-bold">Choose a new password</h1>
      <label className="block text-sm">New password (min 10 characters)
        <input name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" className={input} />
      </label>
      <label className="block text-sm">Confirm new password
        <input name="confirm" type="password" required minLength={10} maxLength={128} autoComplete="new-password" className={input} />
      </label>
      {state?.error && <p role="alert" className="text-sm text-red-300">{state.error}</p>}
      <button disabled={pending} className="w-full rounded-lg bg-brand py-2 font-medium hover:bg-brand-600 disabled:opacity-60">{pending ? "Saving…" : "Update password"}</button>
    </form>
  );
}
