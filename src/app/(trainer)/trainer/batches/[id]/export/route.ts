import { db } from "@/lib/db";
import { getActiveUser } from "@/lib/guards";
import { getProgressRows, progressCsv } from "@/lib/reports";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getActiveUser();
  if (!me) return new Response("Unauthorized", { status: 401 });
  if (me.role !== "TRAINER") return new Response("Forbidden", { status: 403 });

  const { id } = await params;
  // Same 404 whether the batch is missing or simply not theirs.
  const assigned = await db.batchTrainer.findUnique({ where: { batchId_trainerId: { batchId: id, trainerId: me.id } } });
  if (!assigned) return new Response("Not found", { status: 404 });

  return new Response(progressCsv(await getProgressRows({ batchId: id })), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="batch-progress.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
