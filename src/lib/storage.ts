import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Storage abstraction. Local disk now; swap the implementation for S3 / R2 /
 * Vercel Blob later without touching callers (they only use put/get).
 */
export interface FileStorage {
  put(data: Buffer): Promise<string>; // returns opaque storageKey
  get(key: string): Promise<Buffer>;
}

const ROOT = path.resolve(process.env.STORAGE_DIR ?? "storage");

class LocalStorage implements FileStorage {
  private resolve(key: string) {
    // keys are server-generated uuids; reject anything else (path traversal guard)
    if (!/^[0-9a-f-]{36}$/.test(key)) throw new Error("Invalid storage key");
    return path.join(ROOT, key);
  }
  async put(data: Buffer) {
    await mkdir(ROOT, { recursive: true });
    const key = randomUUID();
    await writeFile(this.resolve(key), data);
    return key;
  }
  async get(key: string) {
    return readFile(this.resolve(key));
  }
}

export const storage: FileStorage = new LocalStorage();

export const UPLOAD_LIMITS = {
  maxFiles: 5,
  maxBytesPerFile: 5 * 1024 * 1024,
  allowedExtensions: [".zip", ".pdf", ".png", ".jpg", ".jpeg", ".txt", ".md", ".json", ".yml", ".yaml", ".tf"],
};

const MIME_BY_EXT: Record<string, string> = {
  ".zip": "application/zip", ".pdf": "application/pdf", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".json": "application/json",
};

/** Server-derived content type (never trust the client's). Text-like types fall back to text/plain. */
export function mimeFor(fileName: string) {
  return MIME_BY_EXT[path.extname(fileName).toLowerCase()] ?? "text/plain";
}

export function safeFileName(name: string) {
  return path.basename(name).replace(/[\u0000-\u001f"\\/]/g, "_").slice(0, 120);
}

/** Returns an error message, or null if the files are acceptable. */
export function validateFiles(files: File[], maxFiles = UPLOAD_LIMITS.maxFiles): string | null {
  if (files.length > maxFiles) return `Attach at most ${maxFiles} file${maxFiles === 1 ? "" : "s"}.`;
  for (const f of files) {
    const ext = path.extname(f.name).toLowerCase();
    if (!UPLOAD_LIMITS.allowedExtensions.includes(ext)) return `File type ${ext || "(none)"} is not allowed.`;
    if (f.size > UPLOAD_LIMITS.maxBytesPerFile) return `${f.name} is larger than 5 MB.`;
  }
  return null;
}
