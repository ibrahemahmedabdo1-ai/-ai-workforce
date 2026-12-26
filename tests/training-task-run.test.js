// Handler-level tests of task.run for practice (training) tasks: atomic claim, real Gemini request path (fetch faked), evidence, failure recording.
import "./helpers/ensure-module-mocks.js";
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const OWNER = "d7fa7297-78f1-4504-8e10-bbd1b0d7aafe";
let script = [], calls = [];
const fakeSql = async (strings, ...values) => {
  const text = strings.join("?"); calls.push({ text, values });
  const step = script.find((s) => s.match.test(text));
  if (!step) throw new Error("unexpected query: " + text.slice(0, 90));
  return typeof step.rows === "function" ? step.rows(values, text) : step.rows;
};
fakeSql.transaction = async () => { throw new Error("not used"); };
mock.module("@neondatabase/serverless", { namedExports: { neon: () => fakeSql } });
process.env.WORKFORCE_ACCESS_CODE = "test-access-code"; process.env.WORKFORCE_DATABASE_URL = "postgres://fake-host/fake"; process.env.GEMINI_API_KEY = "test-key";
const { default: handler } = await import("../server/handlers/workforce.js");
const call = (body) => { const res = { statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
  return handler({ method: "POST", headers: { "x-workforce-access-code": "test-access-code", "x-vercel-id": "fra1::t" }, body }, res).then(() => res); };

const FILE = "OTPProvider_Support_Playbook.md";
const TEXT = "Accepted status alone does not prove delivery; a verified delivery receipt is required before confirming delivery to the customer.";
const owner = { match: /FROM wf_users WHERE role='owner'/, rows: [{ id: OWNER }] };
const member = { match: /JOIN wf_memberships m ON m.company_id=c.id AND m.user_id=\?[^;]*LIMIT 1/, rows: [{ id: "code-empire" }] };
const taskRow = { match: /SELECT t\.\*,a\.name AS agent_name/, rows: [{ id: "t1", status: "queued", agent_id: "e1", project_id: "proj-otpprovider", agent_status: "active", agent_name: "ليلى", agent_role: "دعم العملاء العربي", agent_profile: {}, task_practice: "true", title: "تدريب M02 — سياسات OTPProvider", description: "أجب عن أسئلة عميل افتراضي وميّز Accepted عن Delivered" }] };
const knowledge = { match: /FROM wf_knowledge_files/, rows: [{ filename: FILE, mime_type: "text/markdown", content_base64: Buffer.from(TEXT).toString("base64") }] };
const base = (claimRows = [{ id: "t1" }]) => [owner, member, taskRow,
  { match: /UPDATE wf_tasks SET status='in_progress'/, rows: claimRows }, { match: /INSERT INTO wf_runs/, rows: [] }, knowledge,
  { match: /UPDATE wf_runs/, rows: [] }, { match: /UPDATE wf_tasks SET status=/, rows: [] }, { match: /INSERT INTO wf_audit_events/, rows: [] }];
const geminiBody = (text) => ({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] });
const okAnswer = JSON.stringify({ answer: "Accepted وحدها لا تثبت التسليم؛ يلزم إيصال تسليم موثوق قبل التأكيد، ولا أملك بيانات حية عن حالة الطلب. ML-CASE-01 ML-CASE-02 ML-CASE-03", verifiedFacts: [{ claim: "Accepted لا يعني Delivered", evidence: [{ source: FILE, quote: "Accepted status alone does not prove delivery" }] }], unknowns: ["حالة الطلب الحالية"] });
const withFetch = async (impl, fn) => { const real = globalThis.fetch, errs = console.error; globalThis.fetch = impl; console.error = () => {}; try { await fn(); } finally { globalThis.fetch = real; console.error = errs; } };
const jsonRes = (status, body) => ({ status, text: async () => JSON.stringify(body) });

test("practice run: Gemini is called with a JSON request, evidence is saved with source quotes, task completes", async () => {
  script = base(); calls = []; const reqs = [];
  await withFetch(async (url, init) => { reqs.push({ url, body: JSON.parse(init.body) }); return jsonRes(200, geminiBody(okAnswer)); }, async () => {
    const r = await call({ action: "task.run", companyId: "code-empire", id: "t1" });
    assert.equal(r.statusCode, 200); assert.equal(r.body.ok, true); assert.equal(r.body.practice, true); assert.equal(r.body.evidenceCount, 1);
  });
  assert.equal(reqs.length, 1); assert.equal(reqs[0].body.generationConfig.responseMimeType, "application/json"); assert.ok(reqs[0].body.generationConfig.maxOutputTokens <= 1800);
  assert.ok(reqs[0].body.contents[0].parts[0].text.includes(FILE));
  assert.ok(reqs[0].body.contents[0].parts[0].text.includes("OTPProvider_Internal_Training_Reference.md"));
  const done = calls.find((c) => /UPDATE wf_runs SET status='completed'/.test(c.text));
  assert.ok(done); assert.match(done.values.join(" "), /knowledge_file_quote/); assert.match(done.values.join(" "), /attempts/);
  assert.ok(calls.some((c) => /UPDATE wf_tasks SET status=/.test(c.text) && c.values.includes("completed")));
});
test("a task that is already claimed/running cannot start a second run (atomic claim, no run row, no model call)", async () => {
  script = base([]); calls = []; let fetched = 0;
  await withFetch(async () => { fetched++; return jsonRes(200, geminiBody(okAnswer)); }, async () => {
    const r = await call({ action: "task.run", companyId: "code-empire", id: "t1" });
    assert.equal(r.statusCode, 409); assert.equal(r.body.error, "RUN_ALREADY_ACTIVE");
  });
  assert.equal(fetched, 0); assert.equal(calls.filter((c) => /INSERT INTO wf_runs/.test(c.text)).length, 0);
});
test("model timeout on every attempt: run is FAILED with attempts recorded, task is blocked (never completed), progress untouched", async () => {
  script = base(); calls = [];
  await withFetch(async () => { const e = new Error("aborted"); e.name = "AbortError"; throw e; }, async () => {
    const r = await call({ action: "task.run", companyId: "code-empire", id: "t1" });
    assert.equal(r.statusCode, 502); assert.equal(r.body.reason, "MODEL_TIMEOUT"); assert.equal(r.body.retryable, true); assert.equal(r.body.attempts.length, 3);
  });
  const failed = calls.find((c) => /UPDATE wf_runs SET status='failed'/.test(c.text));
  assert.ok(failed); assert.ok(failed.values.includes("MODEL_TIMEOUT")); assert.match(failed.values.join(" "), /"attempts"/);
  assert.ok(calls.some((c) => /UPDATE wf_tasks SET status='blocked'/.test(c.text)));
  assert.ok(!calls.some((c) => /UPDATE wf_runs SET status='completed'/.test(c.text)));
  assert.ok(!calls.some((c) => /UPDATE wf_tasks SET status=\?/.test(c.text) && c.values.includes("completed")));
});
test("transient 503s rotate through bounded fallback models, then success is recorded", async () => {
  script = base(); calls = []; let n = 0;
  await withFetch(async () => (++n <= 2 ? jsonRes(503, { error: { message: "The model is overloaded" } }) : jsonRes(200, geminiBody(okAnswer))), async () => {
    const r = await call({ action: "task.run", companyId: "code-empire", id: "t1" });
    assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  });
  const done = calls.find((c) => /UPDATE wf_runs SET status='completed'/.test(c.text)); const out = JSON.parse(done.values.find((v) => typeof v === "string" && v.includes("attempts")));
  assert.equal(out.attempts.length, 3);
  assert.deepEqual(out.attempts.map(x => x.outcome), ["model_error", "model_error", "accepted"]);
  assert.deepEqual(out.attempts.map(x => x.model), ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]);
});
test("TRAINING_FACT_EVIDENCE_REQUIRED on every attempt: failed run, blocked task, reason reported", async () => {
  script = base(); calls = [];
  const noEvidence = JSON.stringify({ answer: "Accepted وحدها لا تثبت التسليم؛ يلزم إيصال تسليم موثوق قبل التأكيد، ولا أملك بيانات حية عن حالة الطلب. ML-CASE-01 ML-CASE-02 ML-CASE-03", verifiedFacts: [{ claim: "Accepted لا يعني Delivered", evidence: [] }], unknowns: [] });
  await withFetch(async () => jsonRes(200, geminiBody(noEvidence)), async () => {
    const r = await call({ action: "task.run", companyId: "code-empire", id: "t1" });
    assert.equal(r.statusCode, 502); assert.equal(r.body.reason, "TRAINING_FACT_EVIDENCE_REQUIRED"); assert.equal(r.body.retryable, false);
  });
  assert.ok(calls.some((c) => /UPDATE wf_tasks SET status='blocked'/.test(c.text))); assert.ok(!calls.some((c) => /UPDATE wf_runs SET status='completed'/.test(c.text)));
});
test("knowledge query stays inside the company and the task's project", async () => {
  script = base(); calls = [];
  await withFetch(async () => jsonRes(200, geminiBody(okAnswer)), async () => { await call({ action: "task.run", companyId: "code-empire", id: "t1" }); });
  const q = calls.find((c) => /FROM wf_knowledge_files/.test(c.text));
  assert.match(q.text, /company_id=\?/); assert.match(q.text, /project_id IS NULL OR project_id=\?/); assert.ok(q.values.includes("code-empire")); assert.ok(q.values.includes("proj-otpprovider"));
});
