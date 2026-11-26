/**
 * Copies files from local disk (STORAGE_DIR) into the configured S3-compatible bucket.
 * Storage keys are identical across drivers, so the database needs no changes: copy, then
 * switch STORAGE_DRIVER=s3 and restart. Safe to re-run (objects are overwritten with the same bytes).
 *
 *   STORAGE_DRIVER=s3 S3_BUCKET=... S3_REGION=... [S3_ENDPOINT=...] [S3_ACCESS_KEY_ID=... S3_SECRET_ACCESS_KEY=...] \
 *     npx tsx scripts/migrate-storage.ts [--dry-run]
 */
import { PrismaClient } from "@prisma/client";
import { createStorage, LocalStorage, StorageNotFoundError } from "../src/lib/storage";

const db = new PrismaClient();
const dryRun = process.argv.includes("--dry-run");

async function main() {
  if ((process.env.STORAGE_DRIVER ?? "").toLowerCase() !== "s3") {
    throw new Error("Set STORAGE_DRIVER=s3 (and the S3_* variables): the S3 bucket is the migration destination.");
  }
  const from = new LocalStorage(); // reads STORAGE_DIR
  const to = createStorage();

  const [a, b] = await Promise.all([
    db.submissionFile.findMany({ select: { storageKey: true } }),
    db.assignmentSubmission.findMany({ where: { fileKey: { not: null } }, select: { fileKey: true } }),
  ]);
  const keys = [...new Set([...a.map((r) => r.storageKey), ...b.map((r) => r.fileKey!)])];

  let copied = 0;
  const missing: string[] = [];
  for (const key of keys) {
    let data: Buffer;
    try {
      data = await from.get(key);
    } catch (e) {
      if (e instanceof StorageNotFoundError) { missing.push(key); continue; }
      throw e;
    }
    if (!dryRun) await to.putAt(key, data);
    copied++;
  }

  console.log(`${dryRun ? "[dry run] would copy" : "Copied"} ${copied} of ${keys.length} file(s).`);
  if (missing.length) {
    console.error(`${missing.length} file(s) are referenced in the database but missing on local disk:\n  ${missing.join("\n  ")}`);
    process.exitCode = 1;
  }
}

main()
  .catch((e) => { console.error(`Error: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; })
  .finally(() => db.$disconnect());
