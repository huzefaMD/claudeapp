import assert from "node:assert/strict";
import { appUrl, smtpConfigFromEnv } from "../src/lib/mail";
import { cleanSubject, escapeHtml, notificationEmail, passwordResetEmail } from "../src/lib/mail-templates";
import { hashToken } from "../src/lib/password-reset";

// ---- SMTP config: Gmail defaults
const gmail = smtpConfigFromEnv({ SMTP_USER: "me@gmail.com", SMTP_PASSWORD: "app-password" });
assert.deepEqual(
  { host: gmail.host, port: gmail.port, secure: gmail.secure, from: gmail.from },
  { host: "smtp.gmail.com", port: 465, secure: true, from: "me@gmail.com" },
  "defaults target Gmail over implicit TLS, From = the Gmail account",
);
assert.equal(smtpConfigFromEnv({ SMTP_USER: "u", SMTP_PASSWORD: "p", SMTP_PORT: "587" }).secure, false, "587 uses STARTTLS");
assert.equal(smtpConfigFromEnv({ SMTP_USER: "u", SMTP_PASSWORD: "p", SMTP_PORT: "2525", SMTP_SECURE: "true" }).secure, true, "SMTP_SECURE overrides");
assert.equal(smtpConfigFromEnv({ SMTP_USER: "u", SMTP_PASSWORD: "p", MAIL_FROM: "HuzefAI <noreply@x.io>" }).from, "HuzefAI <noreply@x.io>");
assert.equal(smtpConfigFromEnv({ SMTP_USER: "", SMTP_PASSWORD: "", MAIL_FROM: "a@b.c" }).user, undefined, "empty strings (docker-compose) count as unset");
assert.throws(() => smtpConfigFromEnv({ SMTP_USER: "u" }), /both SMTP_USER and SMTP_PASSWORD/);
assert.throws(() => smtpConfigFromEnv({ SMTP_PASSWORD: "p" }), /both SMTP_USER and SMTP_PASSWORD/);
assert.throws(() => smtpConfigFromEnv({}), /requires MAIL_FROM/);
for (const bad of ["abc", "0", "70000", "25.5"]) assert.throws(() => smtpConfigFromEnv({ SMTP_USER: "u", SMTP_PASSWORD: "p", SMTP_PORT: bad }), /Invalid SMTP_PORT/);

// ---- APP_URL
assert.equal(appUrl({ APP_URL: "https://learn.example.com/" }), "https://learn.example.com", "trailing slash trimmed");
assert.equal(appUrl({}), "http://localhost:3000", "dev default when not sending");
assert.throws(() => appUrl({ MAIL_DRIVER: "smtp" }), /APP_URL is required/);
assert.throws(() => appUrl({ APP_URL: "learn.example.com" }), /must start with http/);

// ---- templates
assert.equal(escapeHtml(`<script>alert("x")&'</script>`), "&lt;script&gt;alert(&quot;x&quot;)&amp;&#39;&lt;/script&gt;");
assert.equal(cleanSubject("Hello\r\nBcc: evil@x.com"), "Hello Bcc: evil@x.com", "CR/LF stripped from subjects (header injection)");
assert.equal(cleanSubject("x".repeat(500)).length, 150);
const reset = passwordResetEmail("a@b.c", `<b>Eve</b>`, "https://x.io/reset-password/TOKEN");
assert.ok(reset.text.includes("https://x.io/reset-password/TOKEN") && reset.html!.includes("https://x.io/reset-password/TOKEN"));
assert.ok(!reset.html!.includes("<b>Eve</b>") && reset.html!.includes("&lt;b&gt;Eve&lt;/b&gt;"), "names are HTML-escaped");
const n = notificationEmail("a@b.c", "Sam", "Graded: 18/20", `Nice <img src=x onerror=alert(1)>`, "https://x.io/p", "https://x.io/account");
assert.ok(!n.html!.includes("<img") && n.html!.includes("&lt;img"), "message body is HTML-escaped");
assert.ok(n.text.includes("https://x.io/account"), "every notification links to the opt-out page");
assert.equal(notificationEmail("a@b.c", "Sam", "S", "m", null, "https://x.io/account").text.includes("Open:"), false, "no link line when there's no link");

// ---- reset token hashing
assert.match(hashToken("abc"), /^[0-9a-f]{64}$/);
assert.notEqual(hashToken("abc"), hashToken("abd"));
assert.equal(hashToken("abc"), hashToken("abc"));
console.log("mail: config, templates, escaping OK");
