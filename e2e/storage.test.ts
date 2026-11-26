import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createStorage, LocalStorage, S3Storage, StorageNotFoundError, type FileStorage } from "../src/lib/storage";

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

async function contract(name: string, s: FileStorage) {
  // round trip, byte-exact, including binary and empty payloads
  for (const size of [0, 1, 1024, 5 * 1024 * 1024]) {
    const data = randomBytes(size);
    const key = await s.put(data);
    assert.match(key, /^[0-9a-f-]{36}$/, `${name}: key is a uuid`);
    assert.equal(sha(await s.get(key)), sha(data), `${name}: ${size}-byte round trip`);
  }
  // putAt keeps the key and overwrites
  const key = await s.put(Buffer.from("one"));
  await s.putAt(key, Buffer.from("two"));
  assert.equal((await s.get(key)).toString(), "two", `${name}: putAt overwrites under the same key`);
  // missing object -> typed error (routes turn it into 404)
  await assert.rejects(s.get("00000000-0000-4000-8000-000000000000"), StorageNotFoundError, `${name}: missing -> StorageNotFoundError`);
  // hostile keys never reach the backend
  for (const bad of ["../etc/passwd", "a/b", "", "x", "..%2f..%2fsecret", "0".repeat(36) + "/../x", "uploads/" + key]) {
    await assert.rejects(s.get(bad), /Invalid storage key/, `${name}: rejects key ${JSON.stringify(bad)}`);
    await assert.rejects(s.putAt(bad, Buffer.from("x")), /Invalid storage key/, `${name}: putAt rejects ${JSON.stringify(bad)}`);
  }
  console.log(`storage[${name}]: contract OK`);
}

(async () => {
  // ---- local driver
  const dir = await mkdtemp(path.join(tmpdir(), "hz-storage-"));
  try {
    await contract("local", new LocalStorage(dir));
    assert.ok((await readdir(dir)).length >= 5, "local: files were written to the configured dir");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  // ---- driver selection / config validation
  assert.ok(createStorage({}) instanceof LocalStorage, "defaults to local");
  assert.ok(createStorage({ STORAGE_DRIVER: "LOCAL" }) instanceof LocalStorage, "driver name is case-insensitive");
  assert.throws(() => createStorage({ STORAGE_DRIVER: "ftp" }), /Unknown STORAGE_DRIVER/);
  assert.throws(() => createStorage({ STORAGE_DRIVER: "s3" }), /requires S3_BUCKET/);
  assert.throws(() => createStorage({ STORAGE_DRIVER: "s3", S3_BUCKET: "b", S3_ACCESS_KEY_ID: "k" }), /both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY/);
  assert.throws(() => createStorage({ STORAGE_DRIVER: "s3", S3_BUCKET: "b", S3_SECRET_ACCESS_KEY: "s" }), /both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY/);
  assert.ok(createStorage({ STORAGE_DRIVER: "s3", S3_BUCKET: "b" }) instanceof S3Storage, "s3 with default credential chain is allowed");
  // docker-compose passes unset variables through as empty strings: they must count as "unset"
  const blank = createStorage({ STORAGE_DRIVER: "s3", S3_BUCKET: "b", S3_REGION: "", S3_ENDPOINT: "", S3_ACCESS_KEY_ID: "", S3_SECRET_ACCESS_KEY: "", S3_FORCE_PATH_STYLE: "" }) as unknown as { cfg: Record<string, unknown> };
  assert.equal(blank.cfg.region, "auto");
  assert.equal(blank.cfg.endpoint, undefined);
  assert.equal(blank.cfg.accessKeyId, undefined);
  assert.equal(blank.cfg.forcePathStyle, false);
  console.log("storage: driver selection + config validation OK");

  // ---- S3-compatible driver, only when a test endpoint is provided (e.g. moto or MinIO)
  const endpoint = process.env.TEST_S3_ENDPOINT;
  if (!endpoint) return console.log("storage[s3]: skipped (set TEST_S3_ENDPOINT to run against an S3-compatible server)");
  const { S3Client, CreateBucketCommand, HeadObjectCommand, ListObjectsV2Command } = await import("@aws-sdk/client-s3");
  const cfg = { bucket: "hz-test-" + randomBytes(4).toString("hex"), region: "us-east-1", endpoint, accessKeyId: "test", secretAccessKey: "test", forcePathStyle: true };
  const raw = new S3Client({ region: cfg.region, endpoint, forcePathStyle: true, credentials: { accessKeyId: "test", secretAccessKey: "test" } });
  await raw.send(new CreateBucketCommand({ Bucket: cfg.bucket }));

  const s3 = createStorage({ STORAGE_DRIVER: "s3", S3_BUCKET: cfg.bucket, S3_REGION: cfg.region, S3_ENDPOINT: endpoint, S3_ACCESS_KEY_ID: "test", S3_SECRET_ACCESS_KEY: "test", S3_FORCE_PATH_STYLE: "true" });
  await contract("s3", s3);

  const key = await s3.put(Buffer.from("hello"));
  const head = await raw.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: "uploads/" + key }));
  assert.equal(head.ContentType, "application/octet-stream", "s3: stored as opaque octet-stream");
  const listed = await raw.send(new ListObjectsV2Command({ Bucket: cfg.bucket }));
  assert.ok(listed.Contents!.every((o) => o.Key!.startsWith("uploads/")), "s3: every object lives under the uploads/ prefix");
  // wrong bucket / bad credentials surface as real errors, not as "not found"
  const broken = createStorage({ STORAGE_DRIVER: "s3", S3_BUCKET: "no-such-bucket-xyz", S3_REGION: "us-east-1", S3_ENDPOINT: endpoint, S3_ACCESS_KEY_ID: "test", S3_SECRET_ACCESS_KEY: "test", S3_FORCE_PATH_STYLE: "true" });
  await assert.rejects(broken.get("00000000-0000-4000-8000-000000000000"), (e: Error) => !(e instanceof StorageNotFoundError), "s3: a missing bucket is an error, not a 404");
  console.log("storage[s3]: prefix, content type, error mapping OK");
})().catch((e) => { console.error(e); process.exit(1); });
