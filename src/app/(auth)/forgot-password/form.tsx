"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "./actions";

export function ForgotForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, undefined);
  const input = "w-full rounded-lg border border-white/15 bg-navy-900 px-3 py-2 text-white outline-none focus:border-brand";
  if (state?.sent) {
    return (
      <div className="w-full max-w-sm space-y-4 rounded-2xl bg-navy-800 p-8">
        <h1 className="text-2xl font-bold">Check your email</h1>
        <p role="status" className="text-sm text-white/80">
          If an account exists for <strong>{state.email}</strong>, we&apos;ve sent a link to reset the password. It works once and expires in 1 hour.
        </p>
        <Link href="/login" className="text-sm text-accent-cyan hover:underline">Back to sign in</Link>
      </div>
    );
  }
  return (
    <form action={action} className="w-full max-w-sm space-y-4 rounded-2xl bg-navy-800 p-8">
      <h1 className="text-2xl font-bold">Reset your password</h1>
      <p className="text-sm text-white/70">Enter your account email and we&apos;ll send you a reset link.</p>
      <label className="block text-sm">Email
        <input name="email" type="email" required autoComplete="email" defaultValue={state?.email} className={input} />
      </label>
      {state?.error && <p role="alert" className="text-sm text-red-300">{state.error}</p>}
      <button disabled={pending} className="w-full rounded-lg bg-brand py-2 font-medium hover:bg-brand-600 disabled:opacity-60">{pending ? "Sending…" : "Send reset link"}</button>
      <p className="text-sm"><Link href="/login" className="text-accent-cyan hover:underline">Back to sign in</Link></p>
    </form>
  );
}
