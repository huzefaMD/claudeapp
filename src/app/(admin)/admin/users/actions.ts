"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Role } from "@prisma/client";
import { audit, str, type ActionResult } from "@/lib/admin";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";

const password = z.string().min(10, "Password must be at least 10 characters.").max(128);
const createSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  role: z.enum(["ADMIN", "TRAINER", "STUDENT"]),
  password,
});

const done = () => revalidatePath("/admin", "layout");

/** Would removing admin powers/access from `userId` leave zero active admins? */
async function isLastActiveAdmin(userId: string) {
  const others = await db.user.count({ where: { role: "ADMIN", status: "ACTIVE", id: { not: userId } } });
  return others === 0;
}

export async function createUser(fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = createSchema.safeParse({ name: str(fd, "name"), email: str(fd, "email"), role: str(fd, "role"), password: str(fd, "password") });
  if (!p.success) return { error: p.error.issues[0].message };
  if (await db.user.findUnique({ where: { email: p.data.email } })) return { error: "A user with that email already exists." };

  const user = await db.user.create({
    data: {
      name: p.data.name, email: p.data.email, role: p.data.role,
      passwordHash: await bcrypt.hash(p.data.password, 10),
      ...(p.data.role === "STUDENT" ? { studentProfile: { create: {} } } : {}),
      ...(p.data.role === "TRAINER" ? { trainerProfile: { create: {} } } : {}),
    },
  });
  await audit(admin.id, "user.create", "User", user.id, { email: user.email, role: user.role });
  done();
  return { ok: true, message: `Created ${user.email}.` };
}

export async function setUserStatus(userId: string, status: "ACTIVE" | "SUSPENDED", _fd?: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  if (userId === admin.id) return { error: "You can't suspend your own account." };
  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target) return { error: "User not found." };
  if (status === "SUSPENDED" && target.role === "ADMIN" && (await isLastActiveAdmin(userId))) {
    return { error: "You can't suspend the last active admin." };
  }
  await db.user.update({ where: { id: userId }, data: { status } });
  await audit(admin.id, status === "SUSPENDED" ? "user.suspend" : "user.reactivate", "User", userId, { email: target.email });
  done();
  return { ok: true };
}

export async function resetPassword(userId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = password.safeParse(str(fd, "password"));
  if (!p.success) return { error: p.error.issues[0].message };
  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target) return { error: "User not found." };
  await db.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(p.data, 10), passwordChangedAt: new Date() } });
  await audit(admin.id, "user.reset_password", "User", userId, { email: target.email });
  return { ok: true, message: "Password updated." };
}

export async function changeRole(userId: string, fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const role = z.enum(["ADMIN", "TRAINER", "STUDENT"]).safeParse(str(fd, "role"));
  if (!role.success) return { error: "Choose a valid role." };
  if (userId === admin.id) return { error: "You can't change your own role." };
  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target) return { error: "User not found." };
  if (target.role === role.data) return { error: "That is already their role." };
  if (target.role === "ADMIN" && (await isLastActiveAdmin(userId))) return { error: "You can't demote the last active admin." };

  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { role: role.data as Role } });
    // A user who is no longer a trainer must not stay assigned to batches.
    if (target.role === "TRAINER") await tx.batchTrainer.deleteMany({ where: { trainerId: userId } });
  });
  await audit(admin.id, "user.change_role", "User", userId, { from: target.role, to: role.data });
  done();
  return { ok: true, message: "Role updated." };
}
