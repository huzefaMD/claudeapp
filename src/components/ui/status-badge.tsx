import type { ProjectStatus } from "@prisma/client";
import { STATUS_LABEL } from "@/lib/workflow";

const STYLE: Record<ProjectStatus, string> = {
  NOT_STARTED: "bg-muted text-foreground/70",
  IN_PROGRESS: "bg-blue-100 text-blue-800",
  SUBMITTED: "bg-amber-100 text-amber-800",
  UNDER_REVIEW: "bg-purple-100 text-purple-800",
  CHANGES_REQUESTED: "bg-red-100 text-red-800",
  APPROVED: "bg-green-100 text-green-800",
};

export function StatusBadge({ status }: { status: ProjectStatus }) {
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${STYLE[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}
