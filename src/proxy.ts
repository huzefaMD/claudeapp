import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "./auth.config";
import { HOME_BY_ROLE, PROTECTED_PREFIXES } from "@/lib/roles";
import { clientIp, hitAndCheck, LIMITS } from "@/lib/rate-limit";
import { buildCsp } from "@/lib/security-headers";

const { auth } = NextAuth(authConfig);

// Optimistic, cookie-only check. Real enforcement is in server guards (lib/guards.ts).
export default auth(async (req) => {
  const { pathname } = req.nextUrl;

  // Public certificate lookups: throttle per IP here (not in the page: a render can run more than
  // once per request, so a counter there would drift). Skipped when the IP can't be trusted.
  if (pathname.startsWith("/verify/")) {
    const ip = clientIp(req.headers);
    if (ip) {
      const state = await hitAndCheck(`verify:ip:${ip}`, LIMITS.verifyPerIp.limit, LIMITS.verifyPerIp.windowMs);
      if (state.limited) {
        return new NextResponse("Too many requests. Please wait a minute and try again.", {
          status: 429,
          headers: { "Retry-After": String(state.retryAfterSec), "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
        });
      }
    }
  }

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
  // Per-request nonce: Next.js reads it from the CSP *request* header and stamps its own scripts.
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  // Next.js derives the protocol from X-Forwarded-Proto when a platform terminates TLS for us. A forged
  // header only changes the forger's own response, so no trust decision is needed here (unlike client IPs).
  const https = req.nextUrl.protocol === "https:";
  const csp = buildCsp(nonce, https);
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("content-security-policy", csp);
  return res;
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
