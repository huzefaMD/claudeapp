import assert from "node:assert/strict";
import { summarize, toCsv, type ProgressRow } from "../src/lib/reports";

// ---- CSV: escaping, BOM, line endings
assert.equal(toCsv([["a", "b,c", 'say "hi"', "line\nbreak", null, 5]]), '﻿a,"b,c","say ""hi""","line\nbreak",,5\r\n');

// ---- CSV: spreadsheet formula injection (a student can choose their own name)
for (const evil of ["=HYPERLINK(\"http://x\")", "+1+1", "-2+3", "@SUM(A1)", "\t=1"]) {
  const out = toCsv([[evil]]).replace("﻿", "");
  assert.ok(out.startsWith("'") || out.startsWith('"\''), `not neutralised: ${evil} -> ${out}`);
}
assert.equal(toCsv([[-5]]), "﻿-5\r\n", "real negative numbers stay numeric");
assert.equal(toCsv([["plain"]]), "﻿plain\r\n");

// ---- summaries
const base: ProgressRow = {
  studentName: "A", studentEmail: "a@x", courseId: "c1", courseTitle: "Course 1", batchId: "b1", batchName: "Batch 1",
  enrollmentStatus: "ACTIVE", enrolledAt: new Date(0), lessonsDone: 2, lessonsTotal: 4, projectsApproved: 0, projectsTotal: 1,
  assignmentsGraded: 0, assignmentAvgPct: null, certificateCode: null, certificateRevoked: false,
};
const rows: ProgressRow[] = [
  base,
  { ...base, studentName: "B", lessonsDone: 4, projectsApproved: 1, assignmentsGraded: 1, assignmentAvgPct: 80, certificateCode: "HZ-1" },
  { ...base, studentName: "C", lessonsDone: 4, projectsApproved: 1, certificateCode: "HZ-2", certificateRevoked: true },
  { ...base, studentName: "D", enrollmentStatus: "DROPPED", lessonsDone: 0 },
  { ...base, studentName: "E", batchId: null, batchName: "" },
];
const [c] = summarize(rows, "course");
assert.equal(c.enrolled, 4, "dropped excluded");
assert.equal(c.completed, 1, "revoked certificate doesn't count as completed");
assert.equal(c.avgLessonPct, Math.round((50 + 100 + 100 + 50) / 4));
assert.equal(c.projectsApproved, 2);
assert.equal(c.projectsPossible, 4);
assert.equal(c.avgAssignmentPct, 80, "students with no graded work are ignored, not averaged as 0");
const [b] = summarize(rows, "batch");
assert.equal(b.enrolled, 3, "batch summary skips students without a batch");
assert.equal(summarize([], "course").length, 0);
assert.equal(summarize([{ ...base, lessonsTotal: 0, lessonsDone: 0 }], "course")[0].avgLessonPct, 0, "no lessons -> 0%, not NaN");
console.log("reports: csv + summary logic OK");
