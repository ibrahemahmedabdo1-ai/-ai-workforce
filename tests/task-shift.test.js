import test from "node:test";
import assert from "node:assert/strict";
import { canTransition, missionStatus, DB_STATUSES } from "../api/_lib/task-states.js";
import { buildShiftReport } from "../api/_lib/shift-report.js";

test("lifecycle: completed/cancelled are terminal, completed is reachable only via review, failed can be requeued", () => {
  assert.equal(canTransition("queued", "completed").ok, false);
  assert.equal(canTransition("in_progress", "completed").ok, false);
  assert.equal(canTransition("review", "completed").ok, true);
  assert.equal(canTransition("completed", "in_progress").ok, false);
  assert.equal(canTransition("cancelled", "queued").ok, false);
  assert.equal(canTransition("failed", "queued").ok, true);
  assert.equal(canTransition("queued", "bogus").error, "INVALID_STATUS");
  assert.equal(canTransition("in_progress", "waiting_approval").ok, true);
  assert.equal(missionStatus("queued"), "PENDING"); assert.equal(missionStatus("failed"), "FAILED");
  for (const s of DB_STATUSES) assert.notEqual(missionStatus(s), "UNKNOWN");
});

const A = { id: "e1", name: "x" };
const day = ["2026-12-15T00:00:00.000Z", "2026-12-16T00:00:00.000Z"];
test("shift report counts only stored records and reports gaps instead of inventing attendance", () => {
  const r = buildShiftReport({ agent: A, from: day[0], to: day[1], now: new Date("2026-12-15T20:00:00Z"),
    tasks: [
      { id: "t1", agent_id: "e1", title: "a", status: "completed", created_at: "2026-12-15T08:00:00Z", updated_at: "2026-12-15T10:00:00Z" },
      { id: "t2", agent_id: "e1", title: "b", status: "in_progress", due_at: "2026-12-15T12:00:00Z", created_at: "2026-12-15T09:00:00Z", updated_at: "2026-12-15T09:00:00Z" },
      { id: "t3", agent_id: "e1", title: "c", status: "blocked", created_at: "2026-12-10T09:00:00Z", updated_at: "2026-12-10T09:00:00Z" },
      { id: "t9", agent_id: "OTHER", title: "z", status: "completed", created_at: "2026-12-15T08:00:00Z", updated_at: "2026-12-15T10:00:00Z" }],
    runs: [{ id: "r1", agent_id: "e1", status: "failed", error: "MODEL_TIMEOUT", created_at: "2026-12-15T11:00:00Z" }] });
  assert.deepEqual(r.counts, { received: 2, completed: 1, open: 2, late: 1, openIssues: 1, runs: 1, failedRuns: 1 });
  assert.equal(r.attendance, null); assert.ok(r.dataGaps.some(g => /حضور/.test(g)));
  assert.equal(r.performance.completionRate, 50); assert.equal(r.failureReasons[0].error, "MODEL_TIMEOUT");
});
test("empty day yields zero counts, null rate and all gaps", () => {
  const r = buildShiftReport({ agent: A, from: day[0], to: day[1] });
  assert.equal(r.performance.completionRate, null); assert.equal(r.dataGaps.length, 3);
});
