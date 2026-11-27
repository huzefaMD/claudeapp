import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "./auth.config";
import { HOME_BY_ROLE, PROTECTED_PREFIXES } from "@/lib/roles";

const { auth } = NextAuth(authConfig);

// Optimistic, cookie-only check. Real enforcement is in server guards (lib/guards.ts).
export default auth((req) => {
  const { pathname } = req.nextUrl;
  const role = req.auth?.user?.role;

  const match = PROTECTED_PREFIXES.find(([p]) => pathname === p || pathname.startsWith(p + "/"));
  if (match) {
    if (!role) {
      const url = new URL("/login", req.nextUrl);
      url.searchParams.set("callbackUrl", pathname);
      return NextResponse.redirect(url);
    }
    if (role !== match[1]) return NextResponse.redirect(new URL(HOME_BY_ROLE[role], req.nextUrl));
  }
  if (!match && !role && (pathname === "/account" || pathname.startsWith("/account/"))) {
    const url = new URL("/login", req.nextUrl);
    url.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(url);
  }
  if (pathname === "/login" && role) {
    return NextResponse.redirect(new URL(HOME_BY_ROLE[role], req.nextUrl));
  }
  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
