"use server";

import { revalidatePath } from "next/cache";
import { audit, str, type ActionResult } from "@/lib/admin";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";

const done = () => { revalidatePath("/admin", "layout"); revalidatePath("/dashboard", "layout"); };

export async function revokeCertificate(id: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const note = str(fd, "note").trim().slice(0, 300) || null;
  const res = await db.certificate.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date(), revokeNote: note } });
  if (res.count !== 1) return { error: "Certificate not found or already revoked." };
  await audit(admin.id, "certificate.revoke", "Certificate", id, { note });
  done();
  return { ok: true };
}

export async function reinstateCertificate(id: string, _fd?: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const res = await db.certificate.updateMany({ where: { id, revokedAt: { not: null } }, data: { revokedAt: null, revokeNote: null } });
  if (res.count !== 1) return { error: "Certificate not found or not revoked." };
  await audit(admin.id, "certificate.reinstate", "Certificate", id);
  done();
  return { ok: true };
}
