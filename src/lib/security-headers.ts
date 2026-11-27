/**
 * Content-Security-Policy for HTML pages (set per request in src/proxy.ts, with a fresh nonce).
 * `https`: the request arrived over HTTPS. `upgrade-insecure-requests` is only sent then: on a plain-HTTP
 * deployment it makes browsers fetch every script/stylesheet over https://, which nothing answers, and
 * the whole site breaks (unstyled, no JavaScript).
 */
export function buildCsp(nonce: string, https = false, dev = process.env.NODE_ENV !== "production") {
  return [
    "default-src 'self'",
    // 'strict-dynamic' lets the nonce'd Next.js bootstrap load its chunks; anything injected without the nonce is blocked.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes (e.g. progress-bar widths) need 'unsafe-inline'; it can't execute script.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "frame-src https:", // lessons may embed https videos (YouTube, Vimeo...)
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev || !https ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/** Headers for every response (pages, API routes, downloads). Applied in next.config.ts. */
export const STATIC_SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" }, // legacy twin of CSP frame-ancestors
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

/** Browsers ignore HSTS over plain HTTP, so it's safe to send in production behind any proxy. */
export const HSTS = { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" };
