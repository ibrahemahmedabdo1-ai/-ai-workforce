import test from "node:test";
import assert from "node:assert/strict";
import { buildAlerts } from "../api/_lib/alerts.js";

const now = new Date("2026-12-17T12:00:00Z");
const h = n => new Date(now.getTime() - n * 3600000).toISOString();
const base = (o = {}) => buildAlerts({ now, ...o });

test("no data => no alerts", () => assert.deepEqual(base().counts, { high: 0, medium: 0, info: 0 }));
test("overdue (priority aware), stalled and blocked tasks", () => {
  const r = base({ tasks: [
    { id: "t1", title: "a", status: "queued", priority: "high", due_at: h(2), updated_at: h(3), agent_id: "x" },
    { id: "t2", title: "b", status: "queued", priority: "normal", due_at: h(2), updated_at: h(3), agent_id: "x" },
    { id: "t3", title: "c", status: "in_progress", priority: "normal", updated_at: h(1), agent_id: "x" },
    { id: "t4", title: "d", status: "blocked", priority: "normal", updated_at: h(1), agent_id: "x" },
    { id: "t5", title: "e", status: "in_progress", priority: "normal", updated_at: h(0.1), agent_id: "x" },
    { id: "t6", title: "f", status: "completed", priority: "high", due_at: h(5), updated_at: h(4), agent_id: "x" },
    { id: "t7", title: "g", status: "review", priority: "high", due_at: h(5), updated_at: h(4), agent_id: "x" }] });
  const by = t => r.alerts.filter(a => a.type === t);
  assert.deepEqual(by("task_overdue").map(a => [a.ref, a.severity]).sort(), [["t1", "high"], ["t2", "medium"]]);
  assert.deepEqual(by("task_stalled").map(a => a.ref), ["t3"]); assert.deepEqual(by("task_blocked").map(a => a.ref), ["t4"]);
});
test("failed runs are grouped by error class, only the last 24h, 3+ is high", () => {
  const r = base({ runs: [
    ...[1, 2, 3].map(i => ({ id: "r" + i, status: "failed", error: "MODEL_TIMEOUT", created_at: h(i) })),
    { id: "r4", status: "failed", error: "MODEL_BUSY", created_at: h(2) }, { id: "old", status: "failed", error: "MODEL_BUSY", created_at: h(30) }, { id: "ok", status: "completed", created_at: h(1) }] });
  const f = r.alerts.filter(a => a.type === "runs_failed");
  assert.deepEqual(f.map(a => [a.subject, a.count, a.severity]).sort(), [["MODEL_BUSY", 1, "medium"], ["MODEL_TIMEOUT", 3, "high"]]);
});
test("stale pending approvals and suspended / unqualified employees with open tasks", () => {
  const r = base({
    approvals: [{ id: "p1", status: "pending", action_type: "refund.issue", created_at: h(30) }, { id: "p2", status: "pending", action_type: "x", created_at: h(1) }, { id: "p3", status: "approved", action_type: "x", created_at: h(40) }],
    agents: [{ id: "a1", name: "غير مؤهل", training: null }, { id: "a2", name: "موقوف", training: { suspension: { active: true, reason: "سبب" } } }],
    tasks: [{ id: "t1", title: "m", status: "queued", priority: "normal", updated_at: h(1), agent_id: "a1" }] });
  assert.deepEqual(r.alerts.filter(a => a.type === "approval_waiting").map(a => a.ref), ["p1"]);
  assert.equal(r.alerts.filter(a => a.type === "unqualified_with_tasks")[0].subject, "غير مؤهل");
  assert.equal(r.alerts.filter(a => a.type === "agent_suspended")[0].severity, "info");
});
test("worker stall alert only when queued tasks exist and nothing ran for 26h", () => {
  assert.equal(base({ tasks: [{ id: "t", title: "q", status: "queued", priority: "normal", updated_at: h(1) }], runs: [{ status: "completed", created_at: h(30) }] }).alerts.some(a => a.type === "worker_stalled"), true);
  assert.equal(base({ tasks: [{ id: "t", title: "q", status: "queued", priority: "normal", updated_at: h(1) }], runs: [{ status: "completed", created_at: h(2) }] }).alerts.some(a => a.type === "worker_stalled"), false);
  assert.equal(base({ runs: [] }).alerts.some(a => a.type === "worker_stalled"), false);
});
test("sorted high before medium before info and never exposes task descriptions", () => {
  const r = base({ tasks: [{ id: "t", title: "ع", description: "سري", status: "queued", priority: "urgent", due_at: h(1), updated_at: h(1) }], agents: [{ id: "a", name: "م", training: { suspension: { active: true, reason: "r" } } }] });
  assert.deepEqual(r.alerts.map(a => a.severity), [...r.alerts.map(a => a.severity)].sort((x, y) => ({ high: 0, medium: 1, info: 2 }[x] - { high: 0, medium: 1, info: 2 }[y])));
  assert.ok(!JSON.stringify(r).includes("سري"));
});
