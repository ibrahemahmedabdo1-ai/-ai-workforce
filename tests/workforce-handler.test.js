// Handler-level tests with a faked database driver (run with --experimental-test-module-mocks).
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
const agentRow = { match: /SELECT id,project_id FROM wf_agents/, rows: [{ id: "e1", project_id: "p1" }] };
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
test("database not configured: 503 DATABASE_NOT_CONFIGURED", async () => {
  const saved = process.env.WORKFORCE_DATABASE_URL; delete process.env.WORKFORCE_DATABASE_URL;
  try { reset(); const r = await call(task()); assert.equal(r.statusCode, 503); assert.equal(r.body.error, "DATABASE_NOT_CONFIGURED"); }
  finally { process.env.WORKFORCE_DATABASE_URL = saved; }
});
test("wrong or missing access code: 401", async () => {
  reset(); assert.equal((await call(task(), { code: "nope" })).statusCode, 401);
});
test("agent from another company: 400 INVALID_AGENT, nothing written", async () => {
  reset(owner, member, { match: /SELECT id,project_id FROM wf_agents/, rows: [] });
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


test("bridge owner approval: signed HTTPS callback must succeed before approval is stored", async () => {
  const secret = "test-bridge-secret";
  const oldFetch = globalThis.fetch, oldSecret = process.env.WORKFORCE_BRIDGE_SECRET, oldUrl = process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL;
  process.env.WORKFORCE_BRIDGE_SECRET = secret;
  process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL = "https://otpprovider.com";
  const callsBefore = [];
  globalThis.fetch = async (url, init) => { callsBefore.push({ url: String(url), init }); return { ok: true, status: 200 }; };
  try {
    reset(owner, member,
      { match: /INSERT INTO wf_approvals/, rows: [{ id: "approval-1", status: "approved", decided_at: "2026-12-11T00:00:00Z" }] },
      { match: /INSERT INTO wf_audit_events/, rows: [] });
    const requestId = "d7fa7297-78f1-4504-8e10-bbd1b0d7aafe";
    const r = await call({ action: "bridge.owner.decision", companyId: "code-empire", requestId, decision: "approve" });
    assert.equal(r.statusCode, 200);
    assert.equal(r.body.credentialIssued, false);
    assert.equal(r.body.otpProviderCallbackConfirmed, true);
    assert.equal(callsBefore.length, 1);
    assert.equal(callsBefore[0].url, "https://otpprovider.com/v1/internal/workforce-bridge/" + requestId + "/decision");
    const timestamp = callsBefore[0].init.headers["X-Bridge-Timestamp"];
    const expected = (await import("node:crypto")).createHmac("sha256", secret).update(requestId + ".approve." + timestamp).digest("hex");
    assert.equal(callsBefore[0].init.headers["X-Bridge-Signature"], expected);
    assert.equal(callsBefore[0].init.redirect, "error"); // signature must never follow a redirect to another host
    assert.ok(!JSON.stringify(r.body).includes(secret)); // secret never leaks in responses
    assert.equal(calls.filter(c => /INSERT INTO wf_approvals/.test(c.text)).length, 1);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldSecret === undefined) delete process.env.WORKFORCE_BRIDGE_SECRET; else process.env.WORKFORCE_BRIDGE_SECRET = oldSecret;
    if (oldUrl === undefined) delete process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL; else process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL = oldUrl;
  }
});

test("bridge owner approval: callback failure is fail-closed and stores no approval", async () => {
  const oldFetch = globalThis.fetch, oldSecret = process.env.WORKFORCE_BRIDGE_SECRET, oldUrl = process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL;
  process.env.WORKFORCE_BRIDGE_SECRET = "test-bridge-secret";
  process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL = "https://otpprovider.com";
  globalThis.fetch = async () => ({ ok: false, status: 401 });
  try {
    reset(owner, member);
    const r = await call({ action: "bridge.owner.decision", companyId: "code-empire", requestId: "d7fa7297-78f1-4504-8e10-bbd1b0d7aafe", decision: "approve" });
    assert.equal(r.statusCode, 502);
    assert.equal(r.body.error, "BRIDGE_CALLBACK_REJECTED");
    assert.equal(calls.filter(c => /INSERT/.test(c.text)).length, 0);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldSecret === undefined) delete process.env.WORKFORCE_BRIDGE_SECRET; else process.env.WORKFORCE_BRIDGE_SECRET = oldSecret;
    if (oldUrl === undefined) delete process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL; else process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL = oldUrl;
  }
});

test("bridge owner approval: missing secret and non-OTPProvider hosts are rejected before network access", async () => {
  const oldFetch = globalThis.fetch, oldSecret = process.env.WORKFORCE_BRIDGE_SECRET, oldUrl = process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL;
  let networkCalls = 0;
  globalThis.fetch = async () => { networkCalls++; return { ok: true, status: 200 }; };
  try {
    reset(owner, member);
    delete process.env.WORKFORCE_BRIDGE_SECRET;
    process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL = "https://otpprovider.com";
    let r = await call({ action: "bridge.owner.decision", companyId: "code-empire", requestId: "d7fa7297-78f1-4504-8e10-bbd1b0d7aafe", decision: "approve" });
    assert.equal(r.statusCode, 503);
    process.env.WORKFORCE_BRIDGE_SECRET = "test-bridge-secret";
    process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL = "https://evil.example";
    reset(owner, member);
    r = await call({ action: "bridge.owner.decision", companyId: "code-empire", requestId: "d7fa7297-78f1-4504-8e10-bbd1b0d7aafe", decision: "approve" });
    assert.equal(r.statusCode, 503);
    assert.equal(networkCalls, 0);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldSecret === undefined) delete process.env.WORKFORCE_BRIDGE_SECRET; else process.env.WORKFORCE_BRIDGE_SECRET = oldSecret;
    if (oldUrl === undefined) delete process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL; else process.env.OTP_PROVIDER_BRIDGE_CALLBACK_URL = oldUrl;
  }
});
