import { getActiveUser } from "@/lib/guards";
import { db } from "@/lib/db";
import { storage, StorageNotFoundError } from "@/lib/storage";
import { trainerCanReview } from "@/lib/trainer";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getActiveUser();
  if (!me) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;

  const sub = await db.assignmentSubmission.findUnique({
    where: { id },
    include: { assignment: { select: { courseId: true } } },
  });
  if (!sub?.fileKey) return new Response("Not found", { status: 404 });

  const { role, id: userId } = me;
  const allowed =
    role === "ADMIN" ||
    (role === "STUDENT" && userId === sub.studentId) ||
    (role === "TRAINER" && (await trainerCanReview(userId, sub.studentId, sub.assignment.courseId)));
  if (!allowed) return new Response("Not found", { status: 404 });

  let data: Buffer;
  try {
    data = await storage.get(sub.fileKey);
  } catch (e) {
    if (e instanceof StorageNotFoundError) return new Response("Not found", { status: 404 });
    throw e;
  }
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": sub.mimeType ?? "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(sub.fileName ?? "file")}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
}
