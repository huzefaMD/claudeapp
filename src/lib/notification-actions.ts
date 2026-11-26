"use server";

import { revalidatePath } from "next/cache";
import { getActiveUser } from "@/lib/guards";
import { db } from "@/lib/db";

export async function markAllNotificationsRead(): Promise<void> {
  const me = await getActiveUser();
  if (!me) return;
  await db.notification.updateMany({ where: { userId: me.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/trainer", "layout");
  revalidatePath("/dashboard", "layout");
}
