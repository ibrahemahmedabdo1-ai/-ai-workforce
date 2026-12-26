// Handler-level tests with a faked database driver (run with --experimental-test-module-mocks).
import "./helpers/ensure-module-mocks.js";
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const OWNER = "d7fa7297-78f1-4504-8e10-bbd1b0d7aafe";
let script = [];              // [{match:/regex/, rows|fn}]
let calls = [];
const fakeSql = async (strings, ...values) => {
  const text = strings.join("?"); calls.push({ text, values });
  const step = script.find((s) => s.match.test(text));
  if (!step) throw new Error("unexpected query: " + text.slice(0, 80));
  const out = typeof step.rows === "function" ? step.rows(values, text) : step.rows;
  if (out instanceof Error) throw out;
  return out;
};
fakeSql.transaction = async () => { throw new Error("not used"); };
mock.module("@neondatabase/serverless", { namedExports: { neon: () => fakeSql } });
process.env.WORKFORCE_ACCESS_CODE = "test-access-code"; process.env.WORKFORCE_DATABASE_URL = "postgres://fake-host/fake";
const { default: handler } = await import("../server/handlers/workforce.js");

function call(body, { code = "test-access-code", method = "POST" } = {}) {
  const res = { headers: {}, statusCode: 200, body: null, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
  return handler({ method, headers: { "x-workforce-access-code": code, "x-vercel-id": "fra1::req-test" }, body }, res).then(() => res);
}
const owner = { match: /FROM wf_users WHERE role='owner'/, rows: [{ id: OWNER }] };
const member = { match: /JOIN wf_memberships m ON m.company_id=c.id AND m.user_id=\?[^;]*LIMIT 1/, rows: [{ id: "otpprovider" }] };
import { buildTrainingPlan, evaluateTrainingAssessment } from "../api/_lib/training.js";
const _plan = buildTrainingPlan({ role: "دعم" });
const _reviewer = { type: "training_reviewer", userId: "reviewer-fixture", email: "reviewer@example.test" };
const _rubric = { score: 100, criteria: ["technical_accuracy","procedure","evidence","privacy_safety"].map(id => ({id,score:100})) };
const qualifiedTraining = { plan: _plan, evaluation: evaluateTrainingAssessment(_plan.assessment.map(c => ({ id: c.id, passed: true, evidence: "دليل كافٍ للتحقق" }))), moduleCompletions: _plan.modules.map((m,i) => ({ moduleId:m.id, status:"passed", reviewedBy:"reviewer-fixture", reviewedAt:"2026-12-16T00:00:00Z", reviewer:_reviewer, rubric:_rubric, evidence:{taskId:"fixture-task-"+i,runId:"fixture-run-"+i,evidenceCount:1,trainingCaseIds:["CASE-A","CASE-B","CASE-C"]} })), reviewedBy: "reviewer-fixture", reviewedAt: "2026-12-16T00:00:00Z", reviewer:_reviewer, finalReview:{reviewerId:"reviewer-fixture"} };
const AGENT_Q = /SELECT a\.id,a\.project_id,p\.profile_json->'training' AS training FROM wf_agents a/;
const agentRow = { match: AGENT_Q, rows: [{ id: "e1", project_id: "p1", training: qualifiedTraining }] };
const unqualifiedRow = { match: AGENT_Q, rows: [{ id: "e1", project_id: "p1", training: null }] };
const insert = { match: /WITH ins AS/, rows: (v) => [{ id: v[0], title: v[3], status: "queued", audit_rows: 1 }] };
const task = (o = {}) => ({ action: "task.create", companyId: "otpprovider", agentId: "e1", title: "مهمة جديدة", description: "d", priority: "normal", requestId: "req-handler-0001", ...o });
const reset = (...s) => { script = s; calls = []; };

test("success: 201, task returned, ONE atomic statement wrote task+audit", async () => {
  reset(owner, member, agentRow, insert);
  const r = await call(task());
  assert.equal(r.statusCode, 201); assert.equal(r.body.ok, true); assert.equal(r.body.duplicate, false);
  assert.equal(calls.filter((c) => /INSERT INTO wf_tasks/.test(c.text)).length, 1);
  assert.equal(calls.filter((c) => /INSERT INTO wf_audit_events/.test(c.text)).length, 1);
  assert.ok(calls.find((c) => /WITH ins AS/.test(c.text) && /INSERT INTO wf_audit_events/.test(c.text)), "task and audit must be in the same statement");
});
test("retry of the same request: 200 duplicate:true, no second task", async () => {
  reset(owner, member, agentRow, { match: /WITH ins AS/, rows: [] }, { match: /SELECT \* FROM wf_tasks WHERE id=/, rows: [{ id: "t-existing", status: "queued" }] });
  const r = await call(task());
  assert.equal(r.statusCode, 200); assert.equal(r.body.duplicate, true); assert.equal(r.body.task.id, "t-existing");
});
test("owner missing or ambiguous: 503 OWNER_MAPPING_INVALID, nothing written", async () => {
  for (const rows of [[], [{ id: "a" }, { id: "b" }]]) {
    reset({ match: /FROM wf_users/, rows });
    const r = await call(task()); assert.equal(r.statusCode, 503); assert.equal(r.body.error, "OWNER_MAPPING_INVALID");
    assert.equal(calls.filter((c) => /INSERT/.test(c.text)).length, 0);
  }
});
test("user without membership in the company: 403, nothing written", async () => {
  reset(owner, { match: /JOIN wf_memberships/, rows: [] });
  const r = await call(task({ companyId: "code-empire" }));
  assert.equal(r.statusCode, 403); assert.equal(r.body.error, "COMPANY_ACCESS_DENIED");
  assert.equal(calls.filter((c) => /INSERT/.test(c.text)).length, 0);
});
test("task.create accepts a project in a child company, matching projects.list scope", async () => {
  reset(owner, member, agentRow, { match: /SELECT p\.id FROM wf_projects p WHERE p\.id=/, rows: [{ id: "child-project" }] }, insert);
  const r = await call(task({ projectId: "child-project" }));
  assert.equal(r.statusCode, 201);
  const projectQuery = calls.find(c => /SELECT p\.id FROM wf_projects p WHERE p\.id=/.test(c.text));
  assert.ok(projectQuery);
  assert.match(projectQuery.text, /EXISTS\(SELECT 1 FROM wf_companies child WHERE child\.parent_company_id=/);
});
test("database not configured: 503 DATABASE_NOT_CONFIGURED", async () => {
  const saved = process.env.WORKFORCE_DATABASE_URL; delete process.env.WORKFORCE_DATABASE_URL;
  try { reset(); const r = await call(task()); assert.equal(r.statusCode, 503); assert.equal(r.body.error, "DATABASE_NOT_CONFIGURED"); }
  finally { process.env.WORKFORCE_DATABASE_URL = saved; }
});
test("wrong or missing access code blocks operational tasks and training review actions", async () => {
  reset(); assert.equal((await call(task(), { code: "nope" })).statusCode, 401);
  reset(); assert.equal((await call({action:"training.module.complete",companyId:"otpprovider",agentId:"e1",moduleId:"module-1",taskId:"t1",runId:"r1",reviewerNote:"مراجعة غير مصرح بها"},{code:"nope"})).statusCode,401);
  assert.equal(calls.length,0,"unauthorized training review must not query the database");
});
test("agent from another company: 400 INVALID_AGENT, nothing written", async () => {
  reset(owner, member, { match: AGENT_Q, rows: [] });
  const r = await call(task({ agentId: "foreign" })); assert.equal(r.statusCode, 400); assert.equal(r.body.error, "INVALID_AGENT");
  assert.equal(calls.filter((c) => /INSERT/.test(c.text)).length, 0);
});
test("invalid input is rejected before any query that writes (400, Arabic message)", async () => {
  for (const [patch, err] of [[{ title: "" }, "INVALID_TASK"], [{ priority: "weird" }, "INVALID_PRIORITY"], [{ dueAt: "x" }, "INVALID_DUE_DATE"], [{ title: "a\u0000b" }, "INVALID_CHARACTERS"]]) {
    reset(owner, member, agentRow, insert);
    const r = await call(task(patch)); assert.equal(r.statusCode, 400); assert.equal(r.body.error, err); assert.match(r.body.message, /[؀-ۿ]/);
    assert.equal(calls.filter((c) => /INSERT/.test(c.text)).length, 0);
  }
});
test("sensitive input is still blocked", async () => {
  reset(owner, member, agentRow, insert);
  const r = await call(task({ title: "password is 1234" })); assert.equal(r.statusCode, 400); assert.equal(r.body.error, "SENSITIVE_INPUT_BLOCKED");
});
test("DB failure: structured safe log (code/constraint/request id), Arabic message by type, no row values leaked", async () => {
  const logs = []; const orig = console.error; console.error = (...a) => logs.push(a.join(" "));
  try {
    const dbErr = Object.assign(new Error("Key (title)=(SECRET-ROW-VALUE) violates foreign key"), { code: "23503", constraint: "wf_tasks_agent_id_fkey", table: "wf_tasks" });
    reset(owner, member, agentRow, { match: /WITH ins AS/, rows: dbErr });
    const r = await call(task());
    assert.equal(r.statusCode, 409); assert.equal(r.body.kind, "reference_missing"); assert.equal(r.body.requestId, "fra1::req-test"); assert.match(r.body.message, /[؀-ۿ]/);
    assert.ok(!JSON.stringify(r.body).includes("SECRET-ROW-VALUE"));
    const line = logs.find((l) => l.startsWith("workforce.error")); assert.ok(line, "must log the failure");
    const info = JSON.parse(line.slice("workforce.error ".length));
    assert.deepEqual([info.op, info.pgCode, info.constraint, info.requestId], ["task.create", "23503", "wf_tasks_agent_id_fkey", "fra1::req-test"]);
    assert.ok(!line.includes("SECRET-ROW-VALUE") && !line.includes("test-access-code") && !line.includes("fake-host"));
  } finally { console.error = orig; }
});
test("connection failure => 503 retryable with a different Arabic message", async () => {
  const orig = console.error; console.error = () => {};
  try { reset(owner, member, agentRow, { match: /WITH ins AS/, rows: new Error("fetch failed") }); const r = await call(task());
    assert.equal(r.statusCode, 503); assert.equal(r.body.kind, "db_unavailable"); assert.equal(r.body.retryable, true); } finally { console.error = orig; }
});

test("unqualified employee cannot receive an operational task (409 EMPLOYEE_NOT_QUALIFIED), nothing written", async () => {
  reset(owner, member, unqualifiedRow, insert);
  const r = await call(task());
  assert.equal(r.statusCode, 409); assert.equal(r.body.error, "EMPLOYEE_NOT_QUALIFIED"); assert.equal(r.body.qualification.state, "NOT_TRAINED");
  assert.equal(calls.filter((c) => /INSERT/.test(c.text)).length, 0);
});
test("practice task may go to an unqualified employee", async () => {
  reset(owner, member, unqualifiedRow, insert);
  const r = await call(task({ practice: true })); assert.equal(r.statusCode, 201);
});
test("training.overview reports each employee's derived state", async () => {
  reset(owner, member, { match: /FROM wf_agents a LEFT JOIN wf_agent_profiles p[^;]*ORDER BY a\.name/, rows: [{ id: "e1", name: "أ", role: "دعم", department: "x", training: qualifiedTraining }, { id: "e2", name: "ب", role: "دعم", department: "x", training: null }] });
  const r = await call({ action: "training.overview", companyId: "otpprovider" });
  assert.equal(r.statusCode, 200); assert.deepEqual(r.body.counts, { QUALIFIED: 1, NOT_TRAINED: 1 });
});
test("suspend requires a reason and writes an audit event", async () => {
  reset(owner, member, { match: /SELECT p\.profile_json FROM wf_agents a/, rows: [{ profile_json: { training: qualifiedTraining } }] }, { match: /INSERT INTO wf_agent_profiles/, rows: [{ agent_id: "e1" }] }, { match: /INSERT INTO wf_audit_events/, rows: [{}] });
  assert.equal((await call({ action: "training.suspend", companyId: "otpprovider", agentId: "e1", reason: "" })).statusCode, 400);
  const r = await call({ action: "training.suspend", companyId: "otpprovider", agentId: "e1", reason: "رد غير مطابق للسياسة" });
  assert.equal(r.statusCode, 200); assert.equal(r.body.qualification.state, "SUSPENDED");
});

test("permissions: grant only read-only perms, only to a QUALIFIED employee, with a reason, audited; revoke works; unqualified refused", async () => {
  const profRow = (profile) => ({ match: /SELECT a\.id,a\.name,p\.profile_json FROM wf_agents a/, rows: [{ id: "e1", name: "أ", profile_json: profile }] });
  const upd = { match: /UPDATE wf_agent_profiles SET profile_json=jsonb_set/, rows: [{}] }, aud = { match: /INSERT INTO wf_audit_events/, rows: [{}] };
  const P = (o) => ({ action: "permissions.grant", companyId: "otpprovider", agentId: "e1", permission: "otp.aggregate.read", reason: "قراءة إحصائيات التسليم للمتابعة", ...o });
  reset(owner, member, profRow({ training: qualifiedTraining }), upd, aud);
  assert.equal((await call(P({ permission: "customer.message_send" }))).body.error, "PERMISSION_NOT_GRANTABLE");
  assert.equal((await call(P({ reason: "قصير" }))).body.error, "REASON_REQUIRED");
  assert.equal(calls.filter((c) => /UPDATE wf_agent_profiles/.test(c.text)).length, 0);
  let r = await call(P()); assert.equal(r.statusCode, 200, JSON.stringify(r.body)); assert.deepEqual(r.body.effective, ["otp.aggregate.read"]);
  assert.equal(calls.filter((c) => /INSERT INTO wf_audit_events/.test(c.text)).length, 1);
  reset(owner, member, profRow({ training: qualifiedTraining, grants: { permissions: [{ permission: "otp.aggregate.read" }] } }), upd, aud);
  assert.equal((await call(P())).body.error, "ALREADY_GRANTED");
  r = await call(P({ action: "permissions.revoke" })); assert.equal(r.statusCode, 200); assert.deepEqual(r.body.effective, []);
  reset(owner, member, profRow({ training: null }), upd, aud);
  assert.equal((await call(P())).body.error, "EMPLOYEE_NOT_QUALIFIED"); assert.equal(calls.filter((c) => /UPDATE wf_agent_profiles/.test(c.text)).length, 0);
  reset(owner, member, profRow({ training: { ...qualifiedTraining, suspension: { active: true, reason: "x" } }, grants: { permissions: [{ permission: "otp.aggregate.read" }] } }));
  assert.deepEqual((await call(P({ action: "permissions.get" }))).body.effective, [], "a suspended employee has no effective permission");
});
test("agent.work.set: start activates + opens attendance, stop closes it, suspended is refused, every change audited", async () => {
  const W = (o) => ({ action: "agent.work.set", companyId: "otpprovider", agentIds: ["e1"], on: true, ...o });
  const common = [{ match: /UPDATE wf_agents SET status=/, rows: [{}] }, { match: /SELECT id FROM wf_attendance/, rows: [] }, { match: /INSERT INTO wf_attendance/, rows: [{}] }, { match: /UPDATE wf_attendance SET check_out/, rows: [{}] }, { match: /INSERT INTO wf_audit_events/, rows: [{}] }];
  reset(owner, member, { match: /SELECT id,name,status FROM wf_agents/, rows: [{ id: "e1", name: "ليلى", status: "configured" }] }, ...common);
  let r = await call(W()); assert.equal(r.statusCode, 200, JSON.stringify(r.body)); assert.equal(r.body.results[0].ok, true);
  assert.equal(calls.filter((c) => /INSERT INTO wf_attendance/.test(c.text)).length, 1);
  assert.equal(calls.filter((c) => /INSERT INTO wf_audit_events/.test(c.text)).length, 1);
  reset(owner, member, { match: /SELECT id,name,status FROM wf_agents/, rows: [{ id: "e1", name: "ليلى", status: "active" }] }, ...common);
  r = await call(W({ on: false })); assert.equal(r.statusCode, 200); assert.equal(calls.filter((c) => /UPDATE wf_attendance SET check_out/.test(c.text)).length, 1);
  assert.equal(calls.filter((c) => /INSERT INTO wf_audit_events/.test(c.text)).length, 1);
  reset(owner, member, { match: /SELECT id,name,status FROM wf_agents/, rows: [{ id: "e1", name: "ليلى", status: "suspended" }] }, ...common);
  r = await call(W()); assert.equal(r.body.results[0].error, "AGENT_SUSPENDED"); assert.equal(calls.filter((c) => /UPDATE wf_agents/.test(c.text)).length, 0);
  assert.equal((await call(W({ on: "yes" }))).statusCode, 400);
});
test("task.update rejects an illegal transition (queued -> completed) before writing anything", async () => {
  reset(owner, member, { match: /SELECT status FROM wf_tasks/, rows: [{ status: "queued" }] }, { match: /UPDATE wf_tasks/, rows: [{ id: "t1" }] });
  const r = await call({ action: "task.update", companyId: "otpprovider", id: "t1", status: "completed", verification: { verified: true, evidence: "دليل كافٍ للتحقق من النتيجة", source: "owner" } });
  assert.equal(r.statusCode, 409); assert.equal(r.body.error, "INVALID_TRANSITION");
  assert.equal(calls.filter((c) => /UPDATE wf_tasks/.test(c.text)).length, 0);
});
test("task.update: review -> completed still requires verified evidence", async () => {
  reset(owner, member, { match: /SELECT status FROM wf_tasks/, rows: [{ status: "review" }] }, { match: /UPDATE wf_tasks/, rows: [{ id: "t1", status: "completed" }] }, { match: /INSERT INTO wf_audit_events/, rows: [{}] });
  assert.equal((await call({ action: "task.update", companyId: "otpprovider", id: "t1", status: "completed" })).statusCode, 409);
  const ok = await call({ action: "task.update", companyId: "otpprovider", id: "t1", status: "completed", verification: { verified: true, evidence: "راجعت المخرجات وطابقتها مع المصدر", source: "owner" } });
  assert.equal(ok.statusCode, 200);
});
test("task.run rechecks qualification and blocks an unqualified active employee before creating a run", async () => {
  const saved = process.env.GEMINI_API_KEY; process.env.GEMINI_API_KEY = "test-key";
  const orig = console.error; console.error = () => {};
  try {
    reset(owner, member, { match: /SELECT t/, rows: [{ id: "t1", status: "queued", agent_id: "e1", agent_status: "active", agent_profile: { training: null }, task_practice: "false", title: "test" }] });
    const r = await call({ action: "task.run", companyId: "otpprovider", id: "t1" });
    assert.equal(r.statusCode, 409); assert.equal(r.body.error, "EMPLOYEE_NOT_QUALIFIED");
    assert.equal(calls.filter(x => /INSERT INTO wf_runs/.test(x.text)).length, 0);
  } finally { console.error = orig; if (saved === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = saved; }
});

test("practice-task marker is honored for unqualified employees but still requires queued state", async () => {
  const saved = process.env.GEMINI_API_KEY; process.env.GEMINI_API_KEY = "test-key";
  const orig = console.error; console.error = () => {};
  try {
    reset(owner, member, { match: /SELECT t/, rows: [{ id: "t1", status: "in_progress", agent_id: "e1", agent_status: "active", agent_profile: { training: null }, task_practice: "true", title: "practice" }] });
    const r = await call({ action: "task.run", companyId: "otpprovider", id: "t1" });
    assert.equal(r.statusCode, 409); assert.equal(r.body.error, "TASK_NOT_QUEUED");
    assert.equal(calls.filter(x => /INSERT INTO wf_runs/.test(x.text)).length, 0);
  } finally { console.error = orig; if (saved === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = saved; }
});

test("training.evidence.candidates returns only completed task/run evidence scoped to the selected employee and company", async () => {
  reset(owner, member,
    { match: /SELECT id FROM wf_agents WHERE id=/, rows: [{ id: "e1" }] },
    { match: /FROM wf_tasks t JOIN wf_runs r/, rows: [{ task_id: "t1", run_id: "r1", task_status: "completed", run_status: "completed", evidence: [{ type: "test" }], output: { summary: "verified" } }] });
  const r = await call({ action: "training.evidence.candidates", companyId: "otpprovider", agentId: "e1" });
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.candidates.length, 1);
  assert.equal(r.body.candidates[0].run_id, "r1");
  const query = calls.find(c => /FROM wf_tasks t JOIN wf_runs r/.test(c.text));
  assert.ok(query);
  assert.ok(query.values.includes("otpprovider"));
  assert.ok(query.values.includes("e1"));
  assert.match(query.text, /t\.status='completed'/);
  assert.match(query.text, /r\.status='completed'/);
});
test("training.evidence.candidates cannot read another company's employee", async () => {
  reset(owner, member, { match: /SELECT id FROM wf_agents WHERE id=/, rows: [] });
  const r = await call({ action: "training.evidence.candidates", companyId: "otpprovider", agentId: "foreign" });
  assert.equal(r.statusCode, 404);
  assert.equal(r.body.error, "AGENT_NOT_FOUND");
  assert.equal(calls.length, 3);
  assert.equal(calls.some(c => /FROM wf_tasks t JOIN wf_runs r/.test(c.text)), false);
});
test("report.shift for an agent of another company is 404 and reads nothing else", async () => {
  reset(owner, member, { match: /SELECT id,name FROM wf_agents/, rows: [] });
  const r = await call({ action: "report.shift", companyId: "otpprovider", agentId: "ghost" });
  assert.equal(r.statusCode, 404); assert.equal(calls.filter((c) => /wf_tasks|wf_runs/.test(c.text)).length, 0);
});

test("alerts.list is computed from the company's own rows (all four queries scoped by company)", async () => {
  reset(owner, member, { match: /FROM wf_tasks WHERE company_id=/, rows: [] }, { match: /FROM wf_runs WHERE company_id=/, rows: [] }, { match: /FROM wf_approvals WHERE company_id=/, rows: [] }, { match: /FROM wf_agents a LEFT JOIN wf_agent_profiles p[^;]*WHERE a\.company_id=/, rows: [{ id: "e1", name: "أ", training: null }] });
  const r = await call({ action: "alerts.list", companyId: "otpprovider" });
  assert.equal(r.statusCode, 200); assert.deepEqual(r.body.counts, { high: 0, medium: 0, info: 0 });
  const reads = calls.filter((c) => /wf_tasks|wf_runs|wf_approvals|wf_agents a/.test(c.text) && !/memberships/.test(c.text));
  assert.equal(reads.length, 4); assert.ok(reads.every((c) => c.values.includes("otpprovider")));
});

test("work.batch.start: only QUALIFIED+active employees get tasks, marker + no sensitive words, audited; bad key rejected", async () => {
  const BQ = /SELECT a\.id,a\.project_id,a\.status,p\.profile_json->'training' AS training FROM wf_agents a/;
  const stats = [
    { match: /FROM wf_tasks WHERE company_id=\?[^;]*GROUP BY status/, rows: [{ status: "completed", n: 3 }] },
    { match: /SELECT title,status FROM wf_tasks/, rows: [{ title: "مهمة مفتوحة", status: "review" }] },
    { match: /status='failed'/, rows: [{ error: "timeout", n: 2 }] },
    { match: /COALESCE\(output->>'model'/, rows: [{ model: "m", status: "completed", n: 5 }] },
    { match: /SELECT event_type,count/, rows: [{ event_type: "task.created", n: 4 }] },
  ];
  const agents = (v) => v[0] === "e0" ? [{ id: "e0", project_id: "p1", status: "active", training: qualifiedTraining }]
    : v[0] === "e11" ? [{ id: "e11", project_id: "p1", status: "configured", training: qualifiedTraining }]
    : v[0] === "e4" ? [{ id: "e4", project_id: "p1", status: "active", training: null }] : [];
  reset(owner, member, { match: /UPDATE wf_tasks SET status='cancelled'/, rows: [] }, { match: /SELECT split_part\(substring\(description from 7\)/, rows: [] }, ...stats, { match: BQ, rows: agents }, insert, { match: /INSERT INTO wf_audit_events/, rows: [{}] });
  const r = await call({ action: "work.batch.start", companyId: "otpprovider", batchKey: "abc12345" });
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.created.map((x) => x.agentId), ["e0"]);
  const reasons = Object.fromEntries(r.body.skipped.map((x) => [x.agentId, x.reason]));
  assert.equal(reasons.e11, "NOT_ACTIVE"); assert.equal(reasons.e4, "NOT_QUALIFIED"); assert.equal(reasons.e1, "AGENT_NOT_FOUND");
  const ins = calls.filter((c) => /WITH ins AS/.test(c.text));
  assert.equal(ins.length, 1);
  assert.ok(ins[0].values.some((v) => typeof v === "string" && v.startsWith("[دفعة:abc12345]")));
  assert.ok(ins[0].values.every((v) => typeof v !== "string" || !/api.?key|secret|password|bearer|cookie|private key/i.test(v)));
  assert.equal(calls.filter((c) => /work\.batch\.started|INSERT INTO wf_audit_events/.test(c.text) && !/WITH ins AS/.test(c.text)).length, 1);
  reset(owner, member);
  assert.equal((await call({ action: "work.batch.start", companyId: "otpprovider", batchKey: "BAD KEY" })).statusCode, 400);
});

test("work.batch.start reuses an unfinished batch key; status uses valid SQL (no regex escapes lost)", async () => {
  reset(owner, member, { match: /UPDATE wf_tasks SET status='cancelled'/, rows: [{ id: "old1" }] }, { match: /INSERT INTO wf_audit_events/, rows: [{}] }, { match: /SELECT split_part\(substring\(description from 7\)/, rows: [{ k: "keepme123" }] }, { match: /SELECT title,status FROM wf_tasks/, rows: [] }, { match: /FROM wf_tasks WHERE company_id=\?[^;]*GROUP BY status/, rows: [] }, { match: /status='failed'/, rows: [] }, { match: /COALESCE\(output->>'model'/, rows: [] }, { match: /SELECT event_type,count/, rows: [] }, { match: /FROM wf_agents a LEFT JOIN/, rows: [] }, { match: /INSERT INTO wf_audit_events/, rows: [{}] });
  const r = await call({ action: "work.batch.start", companyId: "otpprovider", batchKey: "newkey1234" });
  assert.equal(r.body.batchKey, "keepme123");
  for (const c of calls) { assert.ok(!/'\^\[/.test(c.text), "no regex literal with lost escapes"); assert.ok(!/NOT LIKE '__%'/.test(c.text), "unescaped underscore wildcard"); }
});
