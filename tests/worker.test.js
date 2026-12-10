import test, { mock } from "node:test";
import assert from "node:assert/strict";

const OWNER = "owner-test";
let queries = [];
let auditCounts = [0, 0];
const fakeSql = async (strings, ...values) => {
  const text = strings.join("?");
  queries.push({ text, values });
  if (/SELECT id FROM wf_users WHERE role='owner'/.test(text)) return [{ id: OWNER }];
  if (/INSERT INTO wf_tasks/.test(text)) {
    return [{ created_count: auditCounts[0], audited_count: auditCounts[1] }];
  }
  return [];
};
mock.module("@neondatabase/serverless", { namedExports: { neon: () => fakeSql } });

process.env.CRON_SECRET = "worker-test-secret";
process.env.WORKFORCE_DATABASE_URL = "postgres://test-host/wftest";
delete process.env.GEMINI_API_KEY;

const { default: handler } = await import("../server/handlers/worker.js");
function call(authorization = "Bearer worker-test-secret") {
  const res = {
    statusCode: 200, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end() { return this; },
  };
  return handler({ method: "GET", headers: { authorization } }, res).then(() => res);
}

test("worker rejects an invalid cron secret before touching the database", async () => {
  queries = [];
  const r = await call("Bearer wrong");
  assert.equal(r.statusCode, 401);
  assert.equal(queries.length, 0);
});

test("scheduled shift task creation writes task and audit in one SQL statement", async () => {
  queries = [];
  auditCounts = [0, 0];
  const r = await call();
  assert.equal(r.statusCode, 503);
  assert.equal(r.body.error, "AI_NOT_CONFIGURED");
  const q = queries.find((x) => /INSERT INTO wf_tasks/.test(x.text));
  assert.ok(q, "shift task insert must execute");
  assert.match(q.text, /WITH clocked AS/);
  assert.match(q.text, /ON CONFLICT \(id\) DO NOTHING/);
  assert.match(q.text, /INSERT INTO wf_audit_events/);
  assert.match(q.text, /'system','task\.created','task'/);
  assert.match(q.text, /jsonb_build_object\('source','shift_scheduler'/);
  assert.match(q.text, /RETURNING resource_id/);
  assert.match(q.text, /FROM inserted/);
});

test("worker fails closed if created task count and audit count differ", async () => {
  queries = [];
  auditCounts = [1, 0];
  const r = await call();
  assert.equal(r.statusCode, 502);
  assert.equal(r.body.error, "WORKER_FAILED");
  assert.ok(queries.some((x) => /INSERT INTO wf_tasks/.test(x.text)));
});
