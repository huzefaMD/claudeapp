import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { normalizeCode } from "@/lib/certificates";
import { PrintButton } from "@/components/print-button";

export const metadata = { title: "Verify certificate · HuzefAI", robots: { index: false } };

async function Certificate({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  const cert = await db.certificate.findUnique({
    where: { code },
    include: { student: { select: { name: true } }, course: { select: { title: true, durationHrs: true } } },
  });
  if (!cert) notFound();

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  const revoked = !!cert.revokedAt;

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <p role="status" className={`rounded-lg p-3 text-center text-sm font-medium print:hidden ${revoked ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800"}`}>
        {revoked ? "This certificate has been revoked and is no longer valid." : "✓ Valid certificate issued by HuzefAI"}
      </p>
      <article className={`rounded-2xl border-4 border-navy-800 bg-white p-10 text-center shadow-lg ${revoked ? "opacity-60" : ""}`} aria-label="Certificate of completion">
        <p className="text-sm uppercase tracking-[0.3em] text-brand-600">Huzef<span className="text-accent-cyan">AI</span></p>
        <h1 className="mt-4 text-3xl font-bold text-navy-900">Certificate of Completion</h1>
        <p className="mt-8 text-foreground/70">This certifies that</p>
        <p className="mt-2 text-4xl font-bold text-navy-800">{cert.student.name}</p>
        <p className="mt-6 text-foreground/70">has successfully completed</p>
        <p className="mt-2 text-2xl font-semibold">{cert.course.title}</p>
        {cert.course.durationHrs > 0 && <p className="mt-1 text-sm text-foreground/70">{cert.course.durationHrs} hours of training</p>}
        <p className="mt-8 text-sm text-foreground/70">Issued {cert.issuedAt.toISOString().slice(0, 10)}</p>
        <p className="mt-6 font-mono text-sm">{cert.code}</p>
        <p className="mt-1 text-xs text-foreground/70">Verify at {proto}://{host}/verify/{cert.code}</p>
      </article>
      <div className="text-center"><PrintButton /></div>
    </div>
  );
}

export default function VerifyPage({ params }: { params: Promise<{ code: string }> }) {
  return (
    <main className="min-h-screen bg-background">
      <Suspense fallback={<div className="mx-auto h-96 max-w-3xl animate-pulse rounded-2xl bg-muted" />}>
        <Certificate params={params} />
      </Suspense>
    </main>
  );
}
