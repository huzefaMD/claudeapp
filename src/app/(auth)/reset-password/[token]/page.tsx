import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/password-reset";
import { ResetForm } from "./form";

export const metadata = { title: "Choose a new password · HuzefAI", robots: { index: false } };

async function Content({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await db.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!row || row.usedAt || row.expiresAt < new Date()) {
    return (
      <div className="w-full max-w-sm space-y-4 rounded-2xl bg-navy-800 p-8">
        <h1 className="text-2xl font-bold">Link expired</h1>
        <p role="alert" className="text-sm text-white/80">This reset link is invalid, has already been used, or has expired.</p>
        <Link href="/forgot-password" className="inline-block rounded-lg bg-brand px-4 py-2 text-sm font-medium hover:bg-brand-600">Request a new link</Link>
      </div>
    );
  }
  return <ResetForm token={token} />;
}

export default function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <main className="grid min-h-screen place-items-center bg-navy-950 px-4 text-white">
      <Suspense fallback={<div className="h-72 w-full max-w-sm rounded-2xl bg-navy-800" />}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}
