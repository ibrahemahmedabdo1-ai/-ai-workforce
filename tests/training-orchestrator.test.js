import test from "node:test";
import assert from "node:assert/strict";
import { nextStep, orderEmployees, moduleTaskTitle, requestIdFor, leaseHeld, queueKey, QUEUE_LIMITS, PRIORITY_IDS } from "../api/_lib/training-orchestrator.js";
import { buildTrainingPlan } from "../api/_lib/training.js";

const emp = (id, name, role = "دعم العملاء العربي", training = {}) => ({ id, name, role, department: "الدعم", status: "active", training });
const NOW = Date.parse("2026-12-19T12:00:00Z");
const iso = (ms) => new Date(NOW + ms).toISOString();
const completion = (m, i) => ({ moduleId: m.id, status: "passed", reviewedBy: "ai-reviewer-practical", reviewedAt: iso(-1000), reviewer: { type: "ai_training_reviewer", agentId: "ai-reviewer-practical" }, rubric: { score: 92, criteria: [1, 2, 3, 4].map((n) => ({ id: "c" + n, score: 92 })) }, evidence: { taskId: "T" + i, runId: "R" + i, evidenceCount: 2, trainingCaseIds: ["a", "b", "c"] } });
const plan = buildTrainingPlan(emp("x", "x")), M = plan.modules;
const task = (agent, m, status, id = "t-" + agent + "-" + m.id + "-" + status, at = 0) => ({ id, agent_id: agent, title: moduleTaskTitle(m), status, created_at: iso(at) });
const run = (task_id, status, extra = {}) => ({ id: "r-" + task_id + "-" + status, task_id, status, error: null, started_at: iso(-30000), finished_at: iso(-20000), ...extra });
const step = (o) => nextStep({ now: NOW, ...o });

test("order: priority list first, then by name; reviewers and inactive employees never enter the queue", () => {
  const list = [emp("zz", "ب"), emp("e5", "أحمد"), emp("ai-reviewer-practical", "مراجع"), { ...emp("e1", "ليلى"), status: "inactive" }, emp("e0", "عمر"), emp("aa", "أ")];
  assert.deepEqual(orderEmployees(list).map((a) => a.id), ["e0", "e5", "aa", "zz"]);
  assert.equal(new Set(PRIORITY_IDS).size, PRIORITY_IDS.length);
});
test("fresh employee: first step creates M01's task with a deterministic idempotency key", () => {
  const r = step({ employees: [emp("e5", "أحمد")] });
  assert.deepEqual({ ...r.step }, { action: "create_task", agentId: "e5", name: "أحمد", moduleId: "M01", requestId: "train_e5_M01_1", attempt: 1 });
  assert.equal(r.summary[0].practicalPercent, 0);
});
test("only ONE step is handed out even with many employees; it belongs to the first in priority order", () => {
  const r = step({ employees: [emp("e1", "ليلى"), emp("e5", "أحمد"), emp("e0", "عمر")] });
  assert.equal(r.step.agentId, "e0"); assert.equal(r.summary.length, 3);
});
test("queued task => run; completed run with no completion => review; both for the same task, in order", () => {
  const e = emp("e5", "أحمد");
  assert.equal(step({ employees: [e], tasks: [task("e5", M[0], "queued", "t1")] }).step.action, "run");
  const r = step({ employees: [e], tasks: [task("e5", M[0], "completed", "t1")], runs: [run("t1", "completed")] });
  assert.deepEqual([r.step.action, r.step.taskId, r.step.runId], ["review", "t1", "r-t1-completed"]);
});
test("resumes from the last unapproved module and never repeats approved ones", () => {
  const e = emp("e5", "أحمد", "x", { moduleCompletions: [completion(M[0], 1), completion(M[1], 2)] });
  const r = step({ employees: [e] });
  assert.equal(r.step.moduleId, "M03"); assert.equal(r.summary[0].completedModules, 2); assert.equal(r.summary[0].practicalPercent, 33.33);
});
test("an invalid/unreviewed completion record is NOT treated as done (same validator as the percentage)", () => {
  const bad = { ...completion(M[0], 1), reviewedBy: null };
  assert.equal(step({ employees: [emp("e5", "أحمد", "x", { moduleCompletions: [bad] })] }).step.moduleId, "M01");
});
test("a running task blocks the queue (busy -> wait) instead of starting another employee", () => {
  const e1 = emp("e0", "عمر"), e2 = emp("e5", "أحمد");
  const r = step({ employees: [e1, e2], tasks: [task("e0", M[0], "in_progress", "t1")], runs: [run("t1", "running", { started_at: iso(-10000), finished_at: null })] });
  assert.equal(r.step.action, "wait"); assert.equal(r.step.agentId, "e0");
});
test("a stale 'running' run (server died) is requeued, not left stuck", () => {
  const r = step({ employees: [emp("e5", "أحمد")], tasks: [task("e5", M[0], "in_progress", "t1")], runs: [run("t1", "running", { started_at: iso(-QUEUE_LIMITS.runStaleMs - 5000), finished_at: null })] });
  assert.deepEqual([r.step.action, r.step.reason], ["requeue", "RUN_ABANDONED"]);
});
test("failed run: cooldown first, then requeue; the failed run never counts as progress", () => {
  const e = emp("e5", "أحمد"), t = [task("e5", M[0], "blocked", "t1")];
  const cool = step({ employees: [e], tasks: t, runs: [run("t1", "failed", { error: "MODEL_TIMEOUT", finished_at: iso(-5000) })] });
  assert.equal(cool.step.action, "wait"); assert.ok(cool.step.retryAfterMs > 0); assert.equal(cool.summary[0].practicalPercent, 0);
  const after = step({ employees: [e], tasks: t, runs: [run("t1", "failed", { error: "MODEL_TIMEOUT", finished_at: iso(-60000) })] });
  assert.deepEqual([after.step.action, after.step.reason], ["requeue", "MODEL_TIMEOUT"]);
});
test("a failed independent review creates a NEW attempt (new idempotency key), not a rerun of the same evidence", () => {
  const e = emp("e5", "أحمد"), t = [task("e5", M[0], "completed", "t1")], runs = [run("t1", "completed")];
  const r = step({ employees: [e], tasks: t, runs, failedReviewRunIds: new Set(["r-t1-completed"]) });
  assert.deepEqual([r.step.action, r.step.requestId, r.step.attempt], ["create_task", "train_e5_M01_2", 2]);
});
test("limits: 3 failed runs or 3 failed reviews halt that employee (owner decision) and the queue moves on", () => {
  const e = emp("e5", "أحمد"), e2 = emp("e6", "مريم");
  const tasks = [1, 2, 3].map((i) => task("e5", M[0], "blocked", "t" + i, i)), runs = tasks.map((t) => run(t.id, "failed", { finished_at: iso(-100000) }));
  const r = step({ employees: [e, e2], tasks, runs });
  assert.equal(r.summary[0].state, "halted"); assert.equal(r.step.agentId, "e6"); assert.equal(r.step.action, "create_task");
  const tasks2 = [1, 2, 3].map((i) => task("e5", M[0], "completed", "c" + i, i)), runs2 = tasks2.map((t) => run(t.id, "completed"));
  const r2 = step({ employees: [e], tasks: tasks2, runs: runs2, failedReviewRunIds: new Set(runs2.map((x) => x.id)) });
  assert.equal(r2.summary[0].state, "halted"); assert.equal(r2.step.action, "halted");
});
test("all modules approved => final_review; after a passed final review => await_owner (never auto-qualified)", () => {
  const done = M.map((m, i) => completion(m, i + 1));
  assert.equal(step({ employees: [emp("e5", "أحمد", "x", { moduleCompletions: done })] }).step.action, "final_review");
  const r = step({ employees: [emp("e5", "أحمد", "x", { moduleCompletions: done, finalReview: { passed: true } })] });
  assert.equal(r.step.action, "await_owner"); assert.equal(r.summary[0].state, "await_owner");
});
test("waiting for owner approval does not block training of the next employee", () => {
  const done = M.map((m, i) => completion(m, i + 1));
  const r = step({ employees: [emp("e0", "عمر", "x", { moduleCompletions: done, finalReview: { passed: true } }), emp("e5", "أحمد")] });
  assert.deepEqual([r.step.action, r.step.agentId], ["create_task", "e5"]);
});
test("suspended employees are skipped; paused queue hands out nothing; all done => idle", () => {
  assert.equal(step({ employees: [emp("e5", "أحمد", "x", { suspension: { active: true } })] }).step.action, "idle");
  assert.equal(step({ employees: [emp("e5", "أحمد")], paused: true }).step.action, "paused");
  assert.equal(step({ employees: [] }).step.action, "idle");
});
test("the same persisted state always yields the same step (stateless => safe after restart)", () => {
  const input = { employees: [emp("e5", "أحمد")], tasks: [task("e5", M[0], "queued", "t1")] };
  assert.deepEqual(step(input), step(JSON.parse(JSON.stringify(input))));
});
test("lease: held by someone else until it expires; renewable by the same holder", () => {
  const st = { lease: { holder: "A", expiresAt: iso(60000) } };
  assert.equal(leaseHeld(st, "B", NOW), true); assert.equal(leaseHeld(st, "A", NOW), false);
  assert.equal(leaseHeld({ lease: { holder: "A", expiresAt: iso(-1) } }, "B", NOW), false); assert.equal(leaseHeld(null, "B", NOW), false);
  assert.equal(queueKey("c", "p"), "__training_queue__:c:p"); assert.equal(requestIdFor("a", "M02", 3), "train_a_M02_3");
});

import { normalizeTaskInput } from "../api/_lib/task-create.js";
test("request ids pass the task-create validator for every employee id (regression: colons were rejected with INVALID_REQUEST_ID)", () => {
  for (const id of [...PRIORITY_IDS, "agent_otp_multilingual_support", "ce-backend", "e1"]) for (const m of ["M01", "M07"]) for (const n of [1, 2, 3]) {
    const r = requestIdFor(id, m, n);
    assert.doesNotThrow(() => normalizeTaskInput({ title: "تدريب", requestId: r }), r);
  }
});

test("retry budget is counted from the owner's latest authorization: old failures halt nothing, new failures still do", () => {
  const e = emp("e5", "أحمد");
  const tasks = [1, 2, 3].map((i) => task("e5", M[0], "blocked", "t" + i, i));
  const mk = (day) => tasks.map((t, i) => run(t.id, "failed", { started_at: `${day}T10:0${i + 1}:00.000Z`, finished_at: `${day}T10:0${i + 1}:30.000Z` }));
  const now = Date.parse("2026-12-20T20:00:00Z");
  assert.equal(nextStep({ employees: [e], tasks, runs: mk("2026-12-18"), now }).step.action, "halted");   // historic budget exhausted
  const fresh = nextStep({ employees: [e], tasks, runs: mk("2026-12-18"), now, windowStart: Date.parse("2026-12-20T19:00:00Z") });
  assert.equal(fresh.step.action, "requeue");                                                              // owner decision => fresh, still bounded budget
  assert.equal(nextStep({ employees: [e], tasks, runs: mk("2026-12-20"), now, windowStart: Date.parse("2026-12-20T09:00:00Z") }).step.action, "halted"); // 3 new failures halt again
});
