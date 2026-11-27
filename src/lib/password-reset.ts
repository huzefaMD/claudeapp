import { createHash } from "node:crypto";

/** Only a SHA-256 of each reset token is stored, so a database leak can't be used to reset passwords. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const RESET_TTL_MS = 60 * 60 * 1000; // links expire after 1 hour
export const RESET_COOLDOWN_MS = 60 * 1000; // at most one email per account per minute
