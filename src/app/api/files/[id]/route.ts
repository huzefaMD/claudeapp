import { getActiveUser } from "@/lib/guards";
import { db } from "@/lib/db";
import { storage, StorageNotFoundError } from "@/lib/storage";
import { trainerCanReview } from "@/lib/trainer";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getActiveUser();
  if (!me) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;

  const file = await db.submissionFile.findUnique({
    where: { id },
    include: { submission: { select: { studentProject: { select: { studentId: true, project: { select: { courseId: true } } } } } } },
  });
  // Same response for "missing" and "forbidden" so ids can't be probed.
  if (!file) return new Response("Not found", { status: 404 });

  const { studentId, project } = file.submission.studentProject;
  const { role, id: userId } = me;
  const allowed =
    role === "ADMIN" ||
    (role === "STUDENT" && userId === studentId) ||
    (role === "TRAINER" && (await trainerCanReview(userId, studentId, project.courseId)));
  if (!allowed) return new Response("Not found", { status: 404 });

  let data: Buffer;
  try {
    data = await storage.get(file.storageKey);
  } catch (e) {
    if (e instanceof StorageNotFoundError) return new Response("Not found", { status: 404 });
    throw e;
  }
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
}
