import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";

export const getAdmin = cache(() => requireRole("ADMIN"));

export type ActionResult = { error?: string; ok?: boolean; message?: string } | void;

export async function audit(actorId: string, action: string, entity: string, entityId?: string, meta?: Prisma.InputJsonValue) {
  await db.auditLog.create({ data: { actorId, action, entity, entityId, meta } });
}

export function slugify(s: string) {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "course";
}

export const str = (fd: FormData, key: string) => String(fd.get(key) ?? "");
