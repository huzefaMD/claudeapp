import Link from "next/link";
import { db } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { ActionForm } from "@/components/ui/action-form";
import { dangerBtn, fieldClass, ghostBtn } from "@/components/ui/styles";
import { reinstateCertificate, revokeCertificate } from "./actions";

export default async function AdminCertificates() {
  const certs = await db.certificate.findMany({
    orderBy: { issuedAt: "desc" },
    take: 100,
    include: { student: { select: { name: true, email: true } }, course: { select: { title: true } } },
  });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Certificates</h1>
      <p className="text-sm text-foreground/70">Certificates are issued automatically when a student completes every lesson and has every project approved. Revoking keeps the record and marks the public verification page as revoked.</p>
      {certs.length === 0 ? (
        <p className="rounded-xl bg-surface p-6 text-foreground/70">No certificates issued yet.</p>
      ) : (
        <ul className="space-y-3">
          {certs.map((c) => (
            <li key={c.id} className="space-y-3 rounded-xl border border-black/10 bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{c.student.name} <span className="font-normal text-foreground/70">· {c.course.title}</span></p>
                  <p className="text-sm text-foreground/70"><span className="font-mono">{c.code}</span> · {fmtDateTime(c.issuedAt)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${c.revokedAt ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800"}`}>{c.revokedAt ? "revoked" : "valid"}</span>
                  <Link href={`/verify/${c.code}`} className="text-sm text-brand-600 hover:underline">Public page</Link>
                </div>
              </div>
              {c.revokedAt ? (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  {c.revokeNote && <span className="text-foreground/70">Reason: {c.revokeNote}</span>}
                  <ActionForm action={reinstateCertificate.bind(null, c.id)} submitLabel="Reinstate" buttonClassName={ghostBtn} />
                </div>
              ) : (
                <ActionForm action={revokeCertificate.bind(null, c.id)} submitLabel="Revoke" buttonClassName={dangerBtn} className="flex flex-wrap items-end gap-2" confirmMessage={`Revoke the certificate for ${c.student.name}?`}>
                  <input name="note" maxLength={300} placeholder="Reason (optional)" aria-label="Revocation reason" className={`${fieldClass} w-72`} />
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
