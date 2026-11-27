import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Storage abstraction: callers only use put/get and an opaque `storageKey` kept in the database.
 * Drivers: local disk (default) or any S3-compatible store (AWS S3, Cloudflare R2, MinIO...).
 * Select with STORAGE_DRIVER=local|s3 (see .env.example). Keys are identical across drivers, so
 * existing database rows keep working after `scripts/migrate-storage.ts` copies the files.
 */
export interface FileStorage {
  /** Store data under a fresh random key and return the key. */
  put(data: Buffer): Promise<string>;
  /** Store data under a specific (previously issued) key; used when migrating between drivers. */
  putAt(key: string, data: Buffer): Promise<void>;
  /** Throws StorageNotFoundError when the object doesn't exist. */
  get(key: string): Promise<Buffer>;
}

export class StorageNotFoundError extends Error {
  constructor(key: string) {
    super(`Stored file not found: ${key}`);
    this.name = "StorageNotFoundError";
  }
}

// Keys are server-generated UUIDs; reject anything else (path traversal / key injection guard).
function assertKey(key: string) {
  if (!/^[0-9a-f-]{36}$/.test(key)) throw new Error("Invalid storage key");
  return key;
}

export class LocalStorage implements FileStorage {
  private root: string;
  constructor(root = process.env.STORAGE_DIR ?? "storage") {
    // STORAGE_DIR is only known at runtime. Without this hint Next.js can't scope the filesystem access
    // and traces the ENTIRE project (source, tests, docs) into the standalone/Docker output.
    this.root = path.resolve(/* turbopackIgnore: true */ root);
  }
  async putAt(key: string, data: Buffer) {
    await mkdir(this.root, { recursive: true });
    await writeFile(path.join(this.root, assertKey(key)), data);
  }
  async put(data: Buffer) {
    const key = randomUUID();
    await this.putAt(key, data);
    return key;
  }
  async get(key: string) {
    try {
      return await readFile(path.join(this.root, assertKey(key)));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new StorageNotFoundError(key);
      throw e;
    }
  }
}

export type S3Config = {
  bucket: string;
  region: string;
  endpoint?: string; // set for R2 / MinIO / other S3-compatible services
  accessKeyId?: string; // omit to use the SDK's default credential chain (e.g. an IAM role)
  secretAccessKey?: string;
  forcePathStyle: boolean; // MinIO and most self-hosted S3 need path-style URLs
};

export class S3Storage implements FileStorage {
  private client?: Promise<import("@aws-sdk/client-s3").S3Client>;
  constructor(private cfg: S3Config, private prefix = "uploads/") {}

  // The SDK is loaded lazily so the local driver never pays for it.
  private getClient() {
    this.client ??= import("@aws-sdk/client-s3").then(
      ({ S3Client }) =>
        new S3Client({
          region: this.cfg.region,
          endpoint: this.cfg.endpoint,
          forcePathStyle: this.cfg.forcePathStyle,
          ...(this.cfg.accessKeyId && this.cfg.secretAccessKey
            ? { credentials: { accessKeyId: this.cfg.accessKeyId, secretAccessKey: this.cfg.secretAccessKey } }
            : {}),
        }),
    );
    return this.client;
  }

  async putAt(key: string, data: Buffer) {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    await (await this.getClient()).send(
      // Always an opaque download: the real content type is stored in the database.
      new PutObjectCommand({ Bucket: this.cfg.bucket, Key: this.prefix + assertKey(key), Body: data, ContentType: "application/octet-stream" }),
    );
  }
  async put(data: Buffer) {
    const key = randomUUID();
    await this.putAt(key, data);
    return key;
  }
  async get(key: string) {
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    try {
      const res = await (await this.getClient()).send(new GetObjectCommand({ Bucket: this.cfg.bucket, Key: this.prefix + assertKey(key) }));
      return Buffer.from(await res.Body!.transformToByteArray());
    } catch (e) {
      const name = (e as { name?: string }).name;
      if (name === "NoSuchKey" || name === "NotFound") throw new StorageNotFoundError(key);
      throw e;
    }
  }
}

/** Build the configured driver. Throws a clear error on a half-configured S3 setup. */
export function createStorage(env: Record<string, string | undefined> = process.env): FileStorage {
  const driver = (env.STORAGE_DRIVER ?? "local").toLowerCase();
  if (driver === "local") return new LocalStorage(env.STORAGE_DIR);
  if (driver === "s3") {
    if (!env.S3_BUCKET) throw new Error("STORAGE_DRIVER=s3 requires S3_BUCKET");
    if ((env.S3_ACCESS_KEY_ID && !env.S3_SECRET_ACCESS_KEY) || (!env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY)) {
      throw new Error("Set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither (to use the default credential chain)");
    }
    return new S3Storage({
      bucket: env.S3_BUCKET,
      region: env.S3_REGION || "auto", // R2 uses "auto"; set your real region for AWS S3
      endpoint: env.S3_ENDPOINT || undefined,
      accessKeyId: env.S3_ACCESS_KEY_ID || undefined,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY || undefined,
      forcePathStyle: (env.S3_FORCE_PATH_STYLE ?? "false").toLowerCase() === "true",
    });
  }
  throw new Error(`Unknown STORAGE_DRIVER "${driver}" (use "local" or "s3")`);
}

// Resolved on first use, so building the app never needs storage configuration.
let instance: FileStorage | undefined;
const driver = () => (instance ??= createStorage());
export const storage: FileStorage = {
  put: (d) => driver().put(d),
  putAt: (k, d) => driver().putAt(k, d),
  get: (k) => driver().get(k),
};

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
