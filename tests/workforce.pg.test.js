// End-to-end operations flow through the REAL workforce handler against a REAL PostgreSQL (synthetic data, schema wf_ops, DB name must end with "test").
// Covers: qualification states, assignment gate, suspend/reinstate, approvals + policy, company isolation, shift report, audit trail.
import "./helpers/ensure-module-mocks.js";
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PG = process.env.WF_PG === "1";
const ENV = { ...process.env, PGOPTIONS: "-c search_path=wf_ops" };
const lit = (v) => v === null || v === undefined ? "NULL" : "'" + String(v).replaceAll("'", "''") + "'";
function psql(text, { raw = false } = {}) {
  const out = execFileSync("psql", ["-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", ...(raw ? ["-f", text] : ["-c", text])], { encoding: "utf8", env: ENV, stdio: ["ignore", "pipe", "pipe"] });
  return out;
}
function run(text) {
  const t = text.trim().replace(/;\s*$/, "");
  const wrapped = /^SELECT/i.test(t) ? `SELECT coalesce(json_agg(q),'[]'::json)::text FROM (${t}) q`
    : /^(INSERT|UPDATE|DELETE)/i.test(t) && /\bRETURNING\b/i.test(t) ? `WITH q AS (${t}) SELECT coalesce(json_agg(q),'[]'::json)::text FROM q`
    : t;
  try { const out = psql(wrapped); return /^(SELECT|INSERT|UPDATE|DELETE)/i.test(t) && (/^SELECT/i.test(t) || /RETURNING/i.test(t)) ? JSON.parse(out.trim() || "[]") : []; }
  catch (e) { const m = /ERROR:\s+([0-9A-Z]{5})?/.exec(String(e.stderr)); throw Object.assign(new Error("db: " + String(e.stderr).slice(0, 200)), { name: "NeonDbError", code: m?.[1] }); }
}
const pgSql = async (strings, ...values) => run(strings.reduce((acc, s, i) => acc + s + (i < values.length ? lit(values[i]) : ""), ""));
mock.module("@neondatabase/serverless", { namedExports: { neon: () => pgSql } });
process.env.WORKFORCE_ACCESS_CODE = "ops-code"; process.env.WORKFORCE_DATABASE_URL = "postgres://fake"; process.env.GEMINI_API_KEY = "fake";
const { default: handler } = await import("../server/handlers/workforce.js");
const { canExecute } = await import("../api/_lib/approval-policy.js");
mock.method(console, "error", () => {}); mock.method(console, "log", () => {});
const call = (body) => { const res = { statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
  return Promise.resolve(handler({ method: "POST", headers: { "x-workforce-access-code": "ops-code" }, body: { companyId: "co-a", ...body } }, res)).then(() => res); };

test("ops: safety + schema", { skip: !PG }, () => {
  assert.match(psql("SELECT current_database()").trim(), /test$/, "refusing to run against a non-test database");
  psql(new URL("./fixtures/wf-ops-schema.sql", import.meta.url).pathname, { raw: true });
});
test("ops: every employee starts NOT_TRAINED; overview shows only the selected company", { skip: !PG }, async () => {
  const r = await call({ action: "training.overview" });
  assert.equal(r.statusCode, 200); assert.deepEqual(r.body.counts, { NOT_TRAINED: 2 });
  assert.deepEqual(r.body.employees.map(e => e.id).sort(), ["a1", "a2"]);
});
test("ops: company B is unreachable (membership) and B's agent cannot be read through company A", { skip: !PG }, async () => {
  assert.equal((await call({ companyId: "co-b", action: "training.overview" })).statusCode, 403);
  assert.equal((await call({ action: "training.snapshot", agentId: "b1" })).statusCode, 404);
  assert.equal((await call({ action: "training.suspend", agentId: "b1", reason: "اختبار العزل بين الشركات" })).statusCode, 404);
  assert.equal((await call({ action: "report.shift", agentId: "b1" })).statusCode, 404);
});
test("ops: unqualified employee cannot receive a task; nothing is written", { skip: !PG }, async () => {
  const r = await call({ action: "task.create", agentId: "a1", title: "مهمة اختبار", description: "وصف", priority: "normal", requestId: "req-00000001" });
  assert.equal(r.statusCode, 409); assert.equal(r.body.error, "EMPLOYEE_NOT_QUALIFIED");
  assert.equal(run("SELECT count(*)::int n FROM wf_tasks")[0].n, 0);
});
test("ops: a failing assessment keeps the employee out and lists failed skills", { skip: !PG }, async () => {
  const snap = await call({ action: "training.snapshot", agentId: "a1" }); const ids = snap.body.plan.assessment.map(c => c.id);
  const results = ids.map(id => ({ id, passed: id !== "privacy_safety", evidence: "دليل اختبار كافٍ" }));
  const r = await call({ action: "training.assessment.save", agentId: "a1", results });
  assert.equal(r.statusCode, 200); assert.equal(r.body.qualification.state, "TRAINING"); assert.ok(r.body.qualification.failedSkills.some(s => s.id === "privacy_safety"));
  assert.equal((await call({ action: "task.create", agentId: "a1", title: "x مهمة", description: "d", requestId: "req-00000002" })).statusCode, 409);
});
test("ops: simulation-only assessment remains ASSESSMENT_REQUIRED until a real review; attempts persist", { skip: !PG }, async () => {
  const ids = (await call({ action: "training.snapshot", agentId: "a1" })).body.plan.assessment.map(c => c.id);
  const r = await call({ action: "training.assessment.save", agentId: "a1", results: ids.map(id => ({ id, passed: true, evidence: "دليل اختبار كافٍ" })) });
  assert.equal(r.body.qualification.state, "ASSESSMENT_REQUIRED"); assert.equal(r.body.training.attempts.length, 2);
  const ov = await call({ action: "training.overview" }); assert.deepEqual(ov.body.counts, { ASSESSMENT_REQUIRED: 1, NOT_TRAINED: 1 });
  assert.equal(run("SELECT profile_json->'training'->'attempts' a FROM wf_agent_profiles WHERE agent_id='a1'")[0].a.length, 2);
});
test("ops: owner PIN cannot approve training modules; reviewer session endpoint is required", { skip: !PG }, async () => {
  const plan=(await call({action:"training.snapshot",agentId:"a1"})).body.plan;
  const result=await call({action:"training.module.complete",agentId:"a1",moduleId:plan.modules[0].id,taskId:"training-task-1",runId:"training-run-1",reviewerNote:"محاولة اعتماد من حساب المالك"});
  assert.equal(result.statusCode,403);
  assert.equal(result.body.error,"REVIEWER_SESSION_REQUIRED");
  assert.equal(run("SELECT count(*)::int n FROM wf_agent_profiles, jsonb_array_elements(COALESCE(profile_json->'training'->'moduleCompletions','[]'::jsonb)) c WHERE agent_id='a1'")[0].n,0);
});
test("ops: suspension blocks, reinstatement restores only what the assessment supports; both are audited", { skip: !PG }, async () => {
  assert.equal((await call({ action: "training.suspend", agentId: "a1", reason: "" })).statusCode, 400);
  run("UPDATE wf_agent_profiles SET profile_json=jsonb_set(profile_json,'{training,moduleCompletions}',json_build_array(json_build_object('moduleId','legacy-module','status','passed','reviewedBy','owner','reviewedAt',now()::text,'evidence',json_build_object('taskId','legacy-task','runId','legacy-run','evidenceCount',1)))::jsonb) WHERE agent_id='a1'");
  const s = await call({ action: "training.suspend", agentId: "a1", reason: "رد غير مطابق في اختبار" }); assert.equal(s.body.qualification.state, "SUSPENDED");
  assert.equal((await call({ action: "task.create", agentId: "a1", title: "x مهمة", description: "d", requestId: "req-00000003" })).body.error, "EMPLOYEE_NOT_QUALIFIED");
  assert.equal((await call({ action: "training.reinstate", agentId: "a1" })).body.qualification.state, "ASSESSMENT_REQUIRED");
  const assessmentIds=(await call({action:"training.snapshot",agentId:"a1"})).body.plan.assessment.map(c=>c.id);
  const fresh=await call({action:"training.assessment.save",agentId:"a1",results:assessmentIds.map(id=>({id,passed:true,evidence:"إعادة تقييم جديدة بدليل كافٍ"}))});
  assert.equal(fresh.body.qualification.state,"ASSESSMENT_REQUIRED");
  assert.equal(run("SELECT jsonb_array_length(profile_json->'training'->'moduleCompletions') n FROM wf_agent_profiles WHERE agent_id='a1'")[0].n,0,"old module completions must be cleared after reinstatement");
  const ev = run("SELECT event_type FROM wf_audit_events ORDER BY id").map(e => e.event_type);
  for (const t of ["agent.qualification.suspended", "agent.qualification.reinstated", "agent.training.assessment.saved"]) assert.ok(ev.includes(t), t);
});
test("ops: approvals — pending cannot execute, only a human decision can; rejected stays blocked; decisions are audited", { skip: !PG }, async () => {
  const req = await call({ action: "approval.request", actionType: "refund.issue", reason: "طلب استرداد اصطناعي للاختبار", payload: { amount: 1 } });
  assert.equal(req.statusCode, 201); const id = req.body.approval.id;
  const row = () => run(`SELECT * FROM wf_approvals WHERE id='${id}'`)[0];
  assert.equal(canExecute({ actionType: "refund.issue", payload: { amount: 1 }, approval: row() }).error, "APPROVAL_NOT_APPROVED");
  const d = await call({ action: "approval.decide", id, status: "approved" }); assert.equal(d.statusCode, 200);
  assert.equal(canExecute({ actionType: "refund.issue", payload: { amount: 1 }, approval: row() }).allowed, true);
  const flip = await call({ action: "approval.decide", id, status: "rejected" }); // already decided: cannot be flipped
  assert.equal(flip.statusCode, 409); assert.equal(flip.body.error, "APPROVAL_NOT_PENDING"); assert.equal(row().status, "approved");
  const req2 = await call({ action: "approval.request", actionType: "refund.issue", reason: "ثان اصطناعي", payload: { amount: 2 } });
  await call({ action: "approval.decide", id: req2.body.approval.id, status: "rejected" });
  assert.equal(canExecute({ actionType: "refund.issue", payload: { amount: 2 }, approval: run(`SELECT * FROM wf_approvals WHERE id='${req2.body.approval.id}'`)[0] }).error, "APPROVAL_NOT_APPROVED");
  assert.ok(run("SELECT event_type FROM wf_audit_events").some(e => e.event_type === "approval.requested"));
});
test("ops: lifecycle transitions are enforced on real rows; completion needs verified evidence", { skip: !PG }, async () => {
  run(`INSERT INTO wf_tasks(id,company_id,agent_id,title,status,created_by,project_id) VALUES ('t1','co-a','a1','مهمة اصطناعية','queued','11111111-1111-4111-8111-111111111111','pa') RETURNING id`);
  assert.equal((await call({ action: "task.update", id: "t1", status: "completed", verification: { verified: true, evidence: "دليل اختبار كافٍ للتحقق", source: "owner" } })).statusCode, 409);
  assert.equal((await call({ action: "task.update", id: "t1", status: "in_progress" })).statusCode, 200);
  assert.equal((await call({ action: "task.update", id: "t1", status: "review" })).statusCode, 200);
  assert.equal((await call({ action: "task.update", id: "t1", status: "completed" })).statusCode, 409); // no evidence
  assert.equal((await call({ action: "task.update", id: "t1", status: "completed", verification: { verified: true, evidence: "راجعت المخرجات وطابقتها مع المصدر", source: "owner" } })).statusCode, 200);
  assert.equal((await call({ action: "task.update", id: "t1", status: "in_progress" })).statusCode, 409); // terminal
  assert.equal(run("SELECT status FROM wf_tasks WHERE id='t1'")[0].status, "completed");
});
test("ops: shift report is built from stored rows and flags missing attendance", { skip: !PG }, async () => {
  const r = await call({ action: "report.shift", agentId: "a1" });
  assert.equal(r.statusCode, 200); assert.equal(r.body.report.counts.completed, 1, "only the independently verified operational task is completed"); assert.equal(r.body.report.attendance, null); assert.ok(r.body.report.dataGaps.length >= 2);
});
test("ops: alerts reflect real rows — an overdue task and an unqualified employee with open work", { skip: !PG }, async () => {
  run(`INSERT INTO wf_tasks(id,company_id,agent_id,title,status,priority,due_at,created_by,project_id) VALUES ('t2','co-a','a2','مهمة متأخرة اصطناعية','queued','high',now()-interval '3 hours','11111111-1111-4111-8111-111111111111','pa') RETURNING id`);
  const r = await call({ action: "alerts.list" });
  assert.equal(r.statusCode, 200);
  assert.ok(r.body.alerts.some(a => a.type === "task_overdue" && a.ref === "t2" && a.severity === "high"));
  assert.ok(r.body.alerts.some(a => a.type === "unqualified_with_tasks" && a.ref === "a2"));
  assert.ok(!r.body.alerts.some(a => a.ref === "b1"), "no data from company B");
});

// ---------- training queue: lease, pause/resume, isolation (real SQL) ----------
const H1 = "holder-aaaaaaaa", H2 = "holder-bbbbbbbb";
test("queue: only one holder gets the lease; a second session is told to wait", { skip: !PG }, async () => {
  run("DELETE FROM wf_tasks WHERE status='queue_state'");
  const a = await call({ action: "training.queue.next", projectId: "pa", holder: H1 });
  assert.equal(a.statusCode, 200); assert.ok(a.body.leaseExpiresAt); assert.notEqual(a.body.step.action, "lease_busy");
  const b = await call({ action: "training.queue.next", projectId: "pa", holder: H2 });
  assert.equal(b.body.step.action, "lease_busy");
  // the same holder renews instead of being locked out
  assert.ok((await call({ action: "training.queue.next", projectId: "pa", holder: H1 })).body.leaseExpiresAt);
  assert.equal(run("SELECT count(*)::int n FROM wf_tasks WHERE status='queue_state'")[0].n, 1);
});
test("queue: mutating actions require the lease", { skip: !PG }, async () => {
  const r = await call({ action: "training.queue.requeue", projectId: "pa", holder: H2, taskId: "x" });
  assert.equal(r.statusCode, 409); assert.equal(r.body.error, "LEASE_NOT_HELD");
});
test("queue: an expired lease can be taken over, a released one immediately", { skip: !PG }, async () => {
  run("UPDATE wf_tasks SET due_at=now()-interval '1 minute' WHERE status='queue_state'");
  assert.notEqual((await call({ action: "training.queue.next", projectId: "pa", holder: H2 })).body.step.action, "lease_busy");
  assert.equal((await call({ action: "training.queue.release", projectId: "pa", holder: H2 })).statusCode, 200);
  assert.notEqual((await call({ action: "training.queue.next", projectId: "pa", holder: H1 })).body.step.action, "lease_busy");
});
test("queue: next step for an untrained team is creating a deterministic module task (no duplicate requestId)", { skip: !PG }, async () => {
  const r = await call({ action: "training.queue.status", projectId: "pa" });
  assert.equal(r.statusCode, 200); assert.equal(r.body.step.action, "create_task");
  assert.match(r.body.step.requestId, /^train_[a-z0-9_-]+_M01_1$/i);
  const again = await call({ action: "training.queue.status", projectId: "pa" });
  assert.equal(again.body.step.requestId, r.body.step.requestId);
});
test("queue: pause stops the queue, resume continues from the same step, both audited", { skip: !PG }, async () => {
  const before = (await call({ action: "training.queue.status", projectId: "pa" })).body.step;
  const p = await call({ action: "training.queue.pause", projectId: "pa" });
  assert.equal(p.body.paused, true); assert.equal(p.body.step.action, "paused");
  const n = await call({ action: "training.queue.next", projectId: "pa", holder: H1 });
  assert.equal(n.body.step.action, "paused");
  const r = await call({ action: "training.queue.resume", projectId: "pa" });
  assert.equal(r.body.paused, false); assert.deepEqual([r.body.step.action, r.body.step.requestId], [before.action, before.requestId]);
  assert.deepEqual(run("SELECT event_type FROM wf_audit_events WHERE event_type LIKE 'training.queue.%' ORDER BY id").map(e => e.event_type), ["training.queue.paused", "training.queue.resumed"]);
});
test("queue: other company's project is invisible; state rows never show up in task lists", { skip: !PG }, async () => {
  assert.equal((await call({ action: "training.queue.status", projectId: "pb" })).statusCode, 404);
  assert.equal((await call({ companyId: "co-b", action: "training.queue.status", projectId: "pa" })).statusCode, 403);
  const rows = (await call({ action: "task.list" })).body;
  assert.ok(!JSON.stringify(rows).includes("queue_state"));
});
test("queue: report only accepts runs of this project; the owner-approve step is never auto-issued", { skip: !PG }, async () => {
  await call({ action: "training.queue.next", projectId: "pa", holder: H1 });
  assert.equal((await call({ action: "training.queue.report", projectId: "pa", holder: H1, runId: "nope", outcome: "review_failed" })).statusCode, 404);
  assert.equal(run("SELECT count(*)::int n FROM wf_audit_events WHERE event_type='training.owner.approved'")[0].n, 0);
});

test("queue: monitor returns only persisted facts per employee (model, evidence, failure reason) and no secrets", { skip: !PG }, async () => {
  run("DELETE FROM wf_runs; DELETE FROM wf_tasks WHERE status<>'queue_state'");
  run(`INSERT INTO wf_tasks(id,company_id,project_id,agent_id,title,status,created_by) VALUES('mt1','co-a','pa','a1','تدريب M01 — فهم الطلب والتحقق','blocked','11111111-1111-4111-8111-111111111111')`);
  run(`INSERT INTO wf_runs(id,company_id,task_id,agent_id,status,error,output,evidence,started_at,finished_at) VALUES('mr1','co-a','mt1','a1','failed','MODEL_TIMEOUT','{"failed":true,"attempts":[{"n":1,"model":"m-x"}]}','[]',now()-interval '5 minutes',now()-interval '4 minutes')`);
  const r = await call({ action: "training.queue.monitor", projectId: "pa" });
  assert.equal(r.statusCode, 200);
  const row = r.body.rows.find(x => x.agentId === "a1");
  assert.deepEqual([row.runsTotal, row.runsFailed, row.lastRun.error, row.lastRun.model, row.lastRun.evidenceCount], [1, 1, "MODEL_TIMEOUT", "m-x", 0]);
  assert.equal(row.completedModules, 0); assert.equal(row.practicalPercent, 0);
  assert.ok(!JSON.stringify(r.body).includes("ops-code"));
  assert.equal((await call({ companyId: "co-b", action: "training.queue.monitor", projectId: "pa" })).statusCode, 403);
});

// ---------- automated worker: owner authorization, replay guard, DB identity (real SQL) ----------
const qdb = await import("../api/_lib/training-queue-db.js");
test("worker: not authorized by default; only the owner can authorize/revoke, both audited", { skip: !PG }, async () => {
  run("DELETE FROM wf_audit_events");
  const m0 = await call({ action: "training.queue.monitor", projectId: "pa" });
  assert.equal(m0.body.autoTraining.active, false);
  const on = await call({ action: "training.queue.authorize", projectId: "pa", hours: 1 });
  assert.equal(on.statusCode, 200); assert.equal(on.body.autoTraining.enabled, true);
  assert.equal((await call({ action: "training.queue.monitor", projectId: "pa" })).body.autoTraining.active, true);
  await call({ action: "training.queue.revoke", projectId: "pa" });
  assert.equal((await call({ action: "training.queue.monitor", projectId: "pa" })).body.autoTraining.active, false);
  assert.deepEqual(run("SELECT event_type FROM wf_audit_events WHERE event_type LIKE 'training.worker.%' ORDER BY id").map(e => e.event_type), ["training.worker.authorized", "training.worker.revoked"]);
  assert.equal((await call({ companyId: "co-b", action: "training.queue.authorize", projectId: "pa" })).statusCode, 403);
});
test("worker: authorization expires by itself", { skip: !PG }, async () => {
  await call({ action: "training.queue.authorize", projectId: "pa", hours: 1 });
  run(`UPDATE wf_tasks SET description=jsonb_set(description::jsonb,'{autoTraining,expiresAt}',to_jsonb((now()-interval '1 minute')::text))::text WHERE status='queue_state'`);
  assert.equal((await call({ action: "training.queue.monitor", projectId: "pa" })).body.autoTraining.active, false);
});
test("worker: sequence numbers only move forward per GitHub run (old requests cannot be replayed)", { skip: !PG }, async () => {
  const a = { company: "co-a", projectId: "pa", runId: "run-1" };
  assert.equal(await qdb.claimWorkerSeq(pgSql, { ...a, seq: 1 }), true);
  assert.equal(await qdb.claimWorkerSeq(pgSql, { ...a, seq: 1 }), false);   // identical replay
  assert.equal(await qdb.claimWorkerSeq(pgSql, { ...a, seq: 3 }), true);
  assert.equal(await qdb.claimWorkerSeq(pgSql, { ...a, seq: 2 }), false);   // older than the last one
  assert.equal(await qdb.claimWorkerSeq(pgSql, { ...a, runId: "run-2", seq: 1 }), true);
  assert.equal(await qdb.claimWorkerSeq(pgSql, { company: "co-b", projectId: "pb", runId: "run-1", seq: 1 }), false); // no state row there
});
test("worker: DB identity check passes only for a database holding both Preview-enabled AI reviewers", { skip: !PG }, async () => {
  assert.equal(await qdb.isPreviewDatabase(pgSql, "co-a"), false);
  for (const id of ["ai-reviewer-practical", "ai-reviewer-final"]) {
    run(`INSERT INTO wf_agents(id,company_id,name,role,department,status,created_by) VALUES('${id}','co-a','r','r','r','configured','11111111-1111-4111-8111-111111111111')`);
    run(`INSERT INTO wf_agent_profiles(agent_id,company_id,profile_json) VALUES('${id}','co-a','{"authorization_state":"ai_review_enabled_preview"}')`);
  }
  assert.equal(await qdb.isPreviewDatabase(pgSql, "co-a"), true);
  run("DELETE FROM wf_agent_profiles WHERE agent_id LIKE 'ai-reviewer-%'; DELETE FROM wf_agents WHERE id LIKE 'ai-reviewer-%'");
});
test("ops: task handover moves an OPEN task to another employee of the same company, audited; refuses cross-company, closed tasks and short notes", { skip: !PG }, async () => {
  psql("INSERT INTO wf_tasks(id,company_id,agent_id,title,status,created_by) VALUES ('ho1','co-a','a1','مهمة تسليم','pending','11111111-1111-4111-8111-111111111111'),('ho2','co-a','a1','مهمة مكتملة','completed','11111111-1111-4111-8111-111111111111')");
  assert.equal((await call({ action: "task.handover", id: "ho1", toAgentId: "a2", note: "قصيرة" })).body.error, "INVALID_HANDOVER");
  assert.equal((await call({ action: "task.handover", id: "ho1", toAgentId: "b1", note: "تسليم الوردية إلى موظف من شركة أخرى" })).statusCode, 404);
  assert.equal((await call({ action: "task.handover", id: "ho2", toAgentId: "a2", note: "تسليم مهمة مكتملة للاختبار" })).body.error, "TASK_NOT_OPEN");
  const ok = await call({ action: "task.handover", id: "ho1", toAgentId: "a2", note: "تسليم الوردية: المتبقي مراجعة الرد النهائي" });
  assert.equal(ok.statusCode, 200); assert.equal(ok.body.task.agent_id, "a2");
  assert.equal(run("SELECT count(*)::int n FROM wf_audit_events WHERE event_type='task.handed_over' AND resource_id='ho1'")[0].n, 1);
});
