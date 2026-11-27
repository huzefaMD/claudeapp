import type { NextAuthConfig } from "next-auth";

// Edge-safe config (no DB / bcrypt imports); used by proxy.ts
export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.role = user.role;
        token.pwv = user.pwv;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.id;
      session.user.role = token.role;
      session.user.pwv = token.pwv ?? 0;
      return session;
    },
  },
} satisfies NextAuthConfig;
