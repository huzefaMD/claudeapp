"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/auth";
import { db } from "@/lib/db";
import { HOME_BY_ROLE } from "@/lib/roles";

export type LoginState = { error: string; email: string } | undefined;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "");
  try {
    // Don't let Auth.js redirect: we send each role straight to its own home.
    await signIn("credentials", { email, password: formData.get("password"), redirect: false });
  } catch (e) {
    if (e instanceof AuthError) {
      const locked = (e as { code?: string }).code === "rate_limited";
      return { error: locked ? "Too many failed attempts. Please wait about 15 minutes, or reset your password." : "Invalid email or password.", email };
    }
    throw e;
  }

  const callbackUrl = String(formData.get("callbackUrl") ?? "");
  const safe = callbackUrl.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : null;
  const user = await db.user.findUnique({ where: { email: email.toLowerCase() }, select: { role: true } });
  // The proxy still bounces a callbackUrl the role isn't allowed to see back to its home.
  redirect(safe ?? HOME_BY_ROLE[user?.role ?? "STUDENT"]);
}

export async function logoutAction() {
  await signOut({ redirectTo: "/login" });
}
