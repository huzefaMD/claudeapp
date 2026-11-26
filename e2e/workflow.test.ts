import assert from "node:assert/strict";
import { nextStatus, type WorkflowAction } from "../src/lib/workflow";
import type { ProjectStatus as S } from "@prisma/client";

const all: S[] = ["NOT_STARTED","IN_PROGRESS","SUBMITTED","UNDER_REVIEW","CHANGES_REQUESTED","APPROVED"];
const acts: WorkflowAction[] = ["start","submit","startReview","approve","requestChanges"];
const valid: Record<string,S> = {
  "NOT_STARTED:start":"IN_PROGRESS","IN_PROGRESS:submit":"SUBMITTED","CHANGES_REQUESTED:submit":"SUBMITTED",
  "SUBMITTED:startReview":"UNDER_REVIEW","SUBMITTED:approve":"APPROVED","UNDER_REVIEW:approve":"APPROVED",
  "SUBMITTED:requestChanges":"CHANGES_REQUESTED","UNDER_REVIEW:requestChanges":"CHANGES_REQUESTED",
};
let n = 0;
for (const s of all) for (const a of acts) {
  assert.equal(nextStatus(s, a), valid[`${s}:${a}`] ?? null, `${s} + ${a}`); n++;
}
for (const a of acts) assert.equal(nextStatus("APPROVED", a), null, "APPROVED is terminal");
console.log(`workflow: ${n} state/action pairs OK`);
