import { getActiveUser } from "@/lib/guards";
import { getProgressRows, progressCsv } from "@/lib/reports";

export async function GET(req: Request) {
  const me = await getActiveUser();
  if (!me) return new Response("Unauthorized", { status: 401 });
  if (me.role !== "ADMIN") return new Response("Forbidden", { status: 403 });

  const url = new URL(req.url);
  const rows = await getProgressRows({
    courseId: url.searchParams.get("courseId") || undefined,
    batchId: url.searchParams.get("batchId") || undefined,
  });
  return new Response(progressCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="huzefai-progress.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
