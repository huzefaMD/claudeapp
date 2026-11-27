import type { Transporter } from "nodemailer";

export type MailMessage = { to: string; subject: string; text: string; html?: string };

/**
 * Outgoing email. MAIL_DRIVER=console (default) never sends: it logs, so development and CI
 * can't email real people. MAIL_DRIVER=smtp sends through any SMTP server; for Gmail use
 * smtp.gmail.com:465 with an App Password (see README). Settings are read when first used,
 * so building the app needs no mail configuration.
 */
export type SmtpConfig = { host: string; port: number; secure: boolean; user?: string; pass?: string; from: string };

export function smtpConfigFromEnv(env: Record<string, string | undefined> = process.env): SmtpConfig {
  const host = env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(env.SMTP_PORT || 465);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Invalid SMTP_PORT "${env.SMTP_PORT}"`);
  const user = env.SMTP_USER || undefined;
  const pass = env.SMTP_PASSWORD || undefined;
  if (!!user !== !!pass) throw new Error("Set both SMTP_USER and SMTP_PASSWORD, or neither (for an open relay)");
  const from = env.MAIL_FROM || user;
  if (!from) throw new Error("MAIL_DRIVER=smtp requires MAIL_FROM (or SMTP_USER)");
  // Implicit TLS on 465; STARTTLS on other ports (587). SMTP_SECURE overrides.
  const secure = env.SMTP_SECURE ? env.SMTP_SECURE.toLowerCase() === "true" : port === 465;
  return { host, port, secure, user, pass, from };
}

/** Public base URL used in email links. Required when actually sending mail. */
export function appUrl(env: Record<string, string | undefined> = process.env): string {
  const url = (env.APP_URL ?? "").trim().replace(/\/+$/, "");
  if (url) {
    if (!/^https?:\/\//i.test(url)) throw new Error('APP_URL must start with http:// or https://');
    return url;
  }
  if ((env.MAIL_DRIVER ?? "console").toLowerCase() === "smtp") throw new Error("APP_URL is required when MAIL_DRIVER=smtp (links in emails must point at your site)");
  return "http://localhost:3000";
}

let transport: Promise<Transporter> | undefined;
let cfg: SmtpConfig | undefined;

function getTransport() {
  cfg ??= smtpConfigFromEnv();
  transport ??= import("nodemailer").then((nm) =>
    nm.createTransport({
      host: cfg!.host, port: cfg!.port, secure: cfg!.secure,
      ...(cfg!.user ? { auth: { user: cfg!.user, pass: cfg!.pass } } : {}),
      connectionTimeout: 10_000, socketTimeout: 20_000,
    }),
  );
  return { transport, from: cfg.from };
}

/** Throws on failure; callers decide whether a failed email matters (see lib/notify.ts). */
export async function sendMail(msg: MailMessage): Promise<void> {
  const driver = (process.env.MAIL_DRIVER ?? "console").toLowerCase();
  if (driver === "console") {
    // In production never write message bodies (they can hold reset links) to logs.
    const body = process.env.NODE_ENV === "production" ? "" : `\n${msg.text}\n`;
    console.log(`[mail:console] not sent (MAIL_DRIVER=console) to=${msg.to} subject="${msg.subject}"${body}`);
    return;
  }
  if (driver !== "smtp") throw new Error(`Unknown MAIL_DRIVER "${driver}" (use "console" or "smtp")`);
  const { transport: t, from } = getTransport();
  await (await t).sendMail({ from, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html });
}
