import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { clear, clientIp, hit, LIMITS, peek } from "@/lib/rate-limit";
import { authConfig } from "./auth.config";

/** Thrown from authorize() so callers can tell "locked out" apart from "wrong password". */
export class RateLimitedError extends CredentialsSignin {
  code = "rate_limited";
}

// Compared against when the account doesn't exist, so response time doesn't reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

const credsSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1),
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      async authorize(raw, request) {
        const parsed = credsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const email = parsed.data.email.toLowerCase();
        const ip = clientIp(request.headers);
        const emailKey = `login:email:${email}`;
        const ipKey = ip ? `login:ip:${ip}` : null;

        // Locked out? Check before doing any password work. Only failures count, so a successful
        // login can't be used to lock someone out, and attackers burn their own budget.
        const [byEmail, byIp] = await Promise.all([
          peek(emailKey, LIMITS.loginFailuresPerEmail.limit),
          ipKey ? peek(ipKey, LIMITS.loginFailuresPerIp.limit) : null,
        ]);
        if (byEmail.limited || byIp?.limited) throw new RateLimitedError();

        const user = await db.user.findUnique({ where: { email } });
        const passwordOk = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
        if (!user || !passwordOk || user.status !== "ACTIVE") {
          await Promise.all([hit(emailKey, LIMITS.loginFailuresPerEmail.windowMs), ipKey ? hit(ipKey, LIMITS.loginFailuresPerIp.windowMs) : null]);
          return null;
        }
        await clear(emailKey);
        return { id: user.id, name: user.name, email: user.email, role: user.role, pwv: user.passwordChangedAt?.getTime() ?? 0 };
      },
    }),
  ],
});
