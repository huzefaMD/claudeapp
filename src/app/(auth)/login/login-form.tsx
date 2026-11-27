"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAction } from "./actions";

export function LoginForm({ callbackUrl }: { callbackUrl?: string }) {
  const [state, action, pending] = useActionState(loginAction, undefined);
  const input =
    "w-full rounded-lg border border-white/15 bg-navy-900 px-3 py-2 text-white outline-none focus:border-brand";
  return (
    <form action={action} className="w-full max-w-sm space-y-4 rounded-2xl bg-navy-800 p-8">
      <h1 className="text-2xl font-bold">Sign in to Huzef<span className="text-accent-cyan">AI</span></h1>
      <input type="hidden" name="callbackUrl" value={callbackUrl ?? ""} />
      <label className="block text-sm">Email
        <input name="email" type="email" required autoComplete="email" defaultValue={state?.email} className={input} />
      </label>
      <label className="block text-sm">Password
        <input name="password" type="password" required autoComplete="current-password" className={input} />
      </label>
      {state?.error && <p role="alert" className="text-sm text-red-400">{state.error}</p>}
      <p className="text-sm"><Link href="/forgot-password" className="text-accent-cyan hover:underline">Forgot your password?</Link></p>
      <button disabled={pending} className="w-full rounded-lg bg-brand py-2 font-medium hover:bg-brand-600 disabled:opacity-60">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
