import type { MailMessage } from "@/lib/mail";

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Subjects are headers: strip anything that could inject a new header line.
export const cleanSubject = (s: string) => s.replace(/[\r\n]+/g, " ").trim().slice(0, 150);

function layout(heading: string, bodyHtml: string, footerHtml = "") {
  return `<!doctype html><html><body style="margin:0;background:#f5f7fb;font-family:Arial,Helvetica,sans-serif;color:#0b1530">
<div style="max-width:560px;margin:0 auto;padding:24px">
<p style="font-weight:bold;font-size:18px;margin:0 0 16px">Huzef<span style="color:#0891b2">AI</span></p>
<div style="background:#fff;border-radius:12px;padding:24px">
<h1 style="font-size:18px;margin:0 0 12px">${escapeHtml(heading)}</h1>${bodyHtml}</div>
<p style="font-size:12px;color:#5b6477;margin:16px 0 0">${footerHtml}</p></div></body></html>`;
}
const button = (url: string, label: string) =>
  `<p style="margin:20px 0"><a href="${escapeHtml(url)}" style="background:#1f55e0;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;display:inline-block">${escapeHtml(label)}</a></p>
<p style="font-size:12px;color:#5b6477;word-break:break-all">If the button doesn't work, copy this link: ${escapeHtml(url)}</p>`;

export function passwordResetEmail(to: string, name: string, url: string): MailMessage {
  return {
    to,
    subject: "Reset your HuzefAI password",
    text: `Hi ${name},\n\nUse this link to choose a new password (valid for 1 hour, one use):\n${url}\n\nIf you didn't ask for this, you can ignore this email. Your password won't change.\n`,
    html: layout("Reset your password", `<p>Hi ${escapeHtml(name)},</p><p>Use the button below to choose a new password. The link works once and expires in 1 hour.</p>${button(url, "Choose a new password")}`,
      "If you didn't ask for this, ignore this email. Your password won't change."),
  };
}

export function notificationEmail(to: string, name: string, subject: string, message: string, linkUrl: string | null, settingsUrl: string): MailMessage {
  const s = cleanSubject(subject);
  return {
    to,
    subject: s,
    text: `Hi ${name},\n\n${message}\n${linkUrl ? `\nOpen: ${linkUrl}\n` : ""}\nYou get this because email notifications are on. Change that any time: ${settingsUrl}\n`,
    html: layout(s, `<p>Hi ${escapeHtml(name)},</p><p style="white-space:pre-wrap">${escapeHtml(message)}</p>${linkUrl ? button(linkUrl, "Open in HuzefAI") : ""}`,
      `You get this because email notifications are on. <a href="${escapeHtml(settingsUrl)}">Change that</a>.`),
  };
}
