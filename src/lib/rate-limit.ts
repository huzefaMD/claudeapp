import { db } from "@/lib/db";

/**
 * Fixed-window rate limiting backed by PostgreSQL, so limits hold across app instances and restarts.
 * Increments are a single atomic upsert. Concurrent requests can overshoot a limit by a few; that is
 * acceptable for throttling (this is not a billing counter).
 */
export type LimitState = { limited: boolean; retryAfterSec: number };

const OPEN: LimitState = { limited: false, retryAfterSec: 0 };

/** Is `key` already at/over `limit` in its current window? Doesn't count anything. */
export async function peek(key: string, limit: number): Promise<LimitState> {
  const row = await db.rateLimit.findUnique({ where: { key } });
  if (!row || row.resetAt <= new Date() || row.count < limit) return OPEN;
  return { limited: true, retryAfterSec: Math.max(1, Math.ceil((row.resetAt.getTime() - Date.now()) / 1000)) };
}

/** Count one event for `key`; the window starts at the first event and lasts `windowMs`. Returns the new count. */
export async function hit(key: string, windowMs: number): Promise<number> {
  const seconds = windowMs / 1000;
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt")
    VALUES (${key}, 1, now() + make_interval(secs => ${seconds}::double precision))
    ON CONFLICT ("key") DO UPDATE SET
      "count"   = CASE WHEN "RateLimit"."resetAt" <= now() THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" <= now() THEN now() + make_interval(secs => ${seconds}::double precision) ELSE "RateLimit"."resetAt" END
    RETURNING "count"`;
  // Opportunistic cleanup so the table doesn't grow forever.
  if (Math.random() < 0.02) void db.rateLimit.deleteMany({ where: { resetAt: { lt: new Date(Date.now() - 3600_000) } } }).catch(() => {});
  return rows[0].count;
}

/** Count an event and report whether the caller is now over the limit (for "every request counts" limits). */
export async function hitAndCheck(key: string, limit: number, windowMs: number): Promise<LimitState> {
  const count = await hit(key, windowMs);
  if (count <= limit) return OPEN;
  const row = await db.rateLimit.findUnique({ where: { key } });
  return { limited: true, retryAfterSec: row ? Math.max(1, Math.ceil((row.resetAt.getTime() - Date.now()) / 1000)) : Math.ceil(windowMs / 1000) };
}

export async function clear(key: string) {
  await db.rateLimit.deleteMany({ where: { key } });
}

/**
 * Client IP, ONLY when TRUST_PROXY=true (i.e. a reverse proxy you control sets X-Forwarded-For).
 * Otherwise the header is attacker-controlled, so IP-based limits are skipped rather than spoofable.
 */
export function clientIp(headers: { get(name: string): string | null }, env: Record<string, string | undefined> = process.env): string | null {
  if ((env.TRUST_PROXY ?? "").toLowerCase() !== "true") return null;
  const xff = headers.get("x-forwarded-for");
  const ip = (xff ? xff.split(",")[0] : headers.get("x-real-ip"))?.trim();
  return ip && ip.length <= 64 && /^[0-9a-fA-F:.]+$/.test(ip) ? ip.toLowerCase() : null;
}

export const LIMITS = {
  loginFailuresPerEmail: { limit: 8, windowMs: 15 * 60_000 },
  loginFailuresPerIp: { limit: 30, windowMs: 15 * 60_000 },
  forgotPerIp: { limit: 10, windowMs: 60 * 60_000 },
  changePasswordFailuresPerUser: { limit: 5, windowMs: 15 * 60_000 },
  verifyPerIp: { limit: 60, windowMs: 60_000 },
} as const;
