"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/admin";

/**
 * Form that calls a server action without React's automatic form reset:
 * fields keep their values on error, and are cleared only on success.
 */
export function ActionForm({
  action,
  submitLabel,
  children,
  className = "",
  buttonClassName = "rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60",
  confirmMessage,
  resetOnSuccess = true,
}: {
  action: (formData: FormData) => Promise<ActionResult>;
  submitLabel: string;
  children?: React.ReactNode;
  className?: string;
  buttonClassName?: string;
  confirmMessage?: string;
  resetOnSuccess?: boolean;
}) {
  const [result, setResult] = useState<ActionResult>();
  const [pending, start] = useTransition();

  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirmMessage && !window.confirm(confirmMessage)) return;
        const form = e.currentTarget;
        const data = new FormData(form);
        start(async () => {
          const r = await action(data);
          setResult(r);
          if (r?.ok && resetOnSuccess) form.reset();
        });
      }}
    >
      {children}
      {result?.error && <p role="alert" className="mt-2 text-sm text-red-600">{result.error}</p>}
      {result?.ok && result.message && <p role="status" className="mt-2 text-sm text-green-700">{result.message}</p>}
      <button disabled={pending} className={`mt-2 ${buttonClassName}`}>{pending ? "Working…" : submitLabel}</button>
    </form>
  );
}

export const fieldClass = "w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm outline-none focus:border-brand";
export const ghostBtn = "rounded-lg bg-muted px-3 py-1.5 text-sm hover:bg-black/10 disabled:opacity-60";
export const dangerBtn = "rounded-lg bg-red-100 px-3 py-1.5 text-sm text-red-800 hover:bg-red-200 disabled:opacity-60";
