import type { ProjectStatus } from "@prisma/client";

/**
 * Project submission workflow.
 *
 *  NOT_STARTED --start--> IN_PROGRESS --submit--> SUBMITTED --startReview--> UNDER_REVIEW
 *  SUBMITTED | UNDER_REVIEW --approve--> APPROVED (terminal)
 *  SUBMITTED | UNDER_REVIEW --requestChanges--> CHANGES_REQUESTED --submit--> SUBMITTED
 */
export type WorkflowAction = "start" | "submit" | "startReview" | "approve" | "requestChanges";

const TRANSITIONS: Record<WorkflowAction, { from: ProjectStatus[]; to: ProjectStatus }> = {
  start: { from: ["NOT_STARTED"], to: "IN_PROGRESS" },
  submit: { from: ["IN_PROGRESS", "CHANGES_REQUESTED"], to: "SUBMITTED" },
  startReview: { from: ["SUBMITTED"], to: "UNDER_REVIEW" },
  approve: { from: ["SUBMITTED", "UNDER_REVIEW"], to: "APPROVED" },
  requestChanges: { from: ["SUBMITTED", "UNDER_REVIEW"], to: "CHANGES_REQUESTED" },
};

export function nextStatus(from: ProjectStatus, action: WorkflowAction): ProjectStatus | null {
  const t = TRANSITIONS[action];
  return t.from.includes(from) ? t.to : null;
}

/** Statuses a given action may be applied from; use in `where` for atomic updates. */
export function allowedFrom(action: WorkflowAction): ProjectStatus[] {
  return TRANSITIONS[action].from;
}

export function targetOf(action: WorkflowAction): ProjectStatus {
  return TRANSITIONS[action].to;
}

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  CHANGES_REQUESTED: "Changes requested",
  APPROVED: "Approved",
};
