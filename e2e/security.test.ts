import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { clear, clientIp, hit, hitAndCheck, peek } from "../src/lib/rate-limit";
import { buildCsp, STATIC_SECURITY_HEADERS } from "../src/lib/security-headers";

const h = (o: Record<string, string>) => ({ get: (k: string) => o[k.toLowerCase()] ?? null });

(async () => {
  // ---- clientIp: forwarded headers are attacker-controlled unless a trusted proxy sets them
  assert.equal(clientIp(h({ "x-forwarded-for": "1.2.3.4" }), {}), null, "ignored by default (spoofable)");
  assert.equal(clientIp(h({ "x-forwarded-for": "1.2.3.4" }), { TRUST_PROXY: "false" }), null);
  const trust = { TRUST_PROXY: "true" };
  assert.equal(clientIp(h({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }), trust), "1.2.3.4", "first hop");
  assert.equal(clientIp(h({ "x-real-ip": "5.6.7.8" }), trust), "5.6.7.8", "x-real-ip fallback");
  assert.equal(clientIp(h({ "x-forwarded-for": "2001:DB8::1" }), trust), "2001:db8::1", "ipv6, lowercased");
  assert.equal(clientIp(h({}), trust), null);
  for (const bad of ["evil; drop table", "1.2.3.4\r\nX: y", "a".repeat(80), "<script>"]) assert.equal(clientIp(h({ "x-forwarded-for": bad }), trust), null, `rejects ${JSON.stringify(bad).slice(0, 30)}`);

  // ---- CSP
  const prod = buildCsp("NONCE123", true, false), dev = buildCsp("NONCE123", true, true), plainHttp = buildCsp("NONCE123", false, false);
  assert.ok(prod.includes("script-src 'self' 'nonce-NONCE123' 'strict-dynamic'"), "scripts need the nonce");
  assert.ok(!prod.includes("'unsafe-eval'") && !/script-src[^;]*'unsafe-inline'/.test(prod), "prod: no unsafe-eval, no unsafe-inline scripts");
  for (const d of ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", "default-src 'self'", "upgrade-insecure-requests"]) assert.ok(prod.includes(d), `prod has ${d}`);
  assert.ok(dev.includes("'unsafe-eval'") && !dev.includes("upgrade-insecure-requests"), "dev relaxes only what the dev server needs");
  assert.ok(!prod.includes("*") && !/ http:/.test(prod), "no wildcards or plain-http sources");
  assert.ok(!plainHttp.includes("upgrade-insecure-requests"), "plain-HTTP deployments must not upgrade subresources to https (site would break)");
  assert.ok(plainHttp.includes("frame-ancestors 'none'") && plainHttp.includes("nonce-NONCE123") && !/script-src[^;]*'unsafe-inline'/.test(plainHttp), "…but every other protection stays on");
  const keys = STATIC_SECURITY_HEADERS.map((x) => x.key);
  for (const k of ["X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy"]) assert.ok(keys.includes(k), k);

  // ---- limiter against the real database
  const K = "test:unit:" + Date.now();
  await clear(K);
  assert.equal((await peek(K, 3)).limited, false, "fresh key is open");
  for (let i = 1; i <= 3; i++) assert.equal(await hit(K, 60_000), i, `hit ${i}`);
  const st = await peek(K, 3);
  assert.ok(st.limited && st.retryAfterSec > 0 && st.retryAfterSec <= 60, "at the limit -> limited with a retry time");
  assert.equal((await peek(K, 4)).limited, false, "a higher limit isn't reached yet");
  await db.$executeRaw`UPDATE "RateLimit" SET "resetAt" = now() - interval '1 second' WHERE "key" = ${K}`;
  assert.equal((await peek(K, 3)).limited, false, "an expired window is open again");
  assert.equal(await hit(K, 60_000), 1, "…and restarts the count at 1");
  await clear(K);
  assert.equal((await peek(K, 1)).limited, false, "clear() resets");

  const P = K + ":parallel";
  const counts = await Promise.all(Array.from({ length: 20 }, () => hit(P, 60_000)));
  assert.deepEqual([...counts].sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1), "20 concurrent hits are counted exactly (atomic upsert)");
  await clear(P);

  const H = K + ":hc";
  const results = [];
  for (let i = 0; i < 5; i++) results.push((await hitAndCheck(H, 3, 60_000)).limited);
  assert.deepEqual(results, [false, false, false, true, true], "hitAndCheck: first `limit` events pass, the rest are limited");
  await clear(H);
  console.log("security: clientIp, CSP, rate limiter (incl. concurrency) OK");
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
