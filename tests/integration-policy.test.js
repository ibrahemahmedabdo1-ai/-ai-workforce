import test from "node:test";
import assert from "node:assert/strict";
import { requiresApproval, canExecute, payloadHash, SENSITIVE_ACTIONS } from "../api/_lib/approval-policy.js";
import { createOtpIntegration, OPERATIONS, MISSING, signRequest } from "../api/_lib/otp-integration.js";

const approved = (o = {}) => ({ action_type: "refund.issue", status: "approved", decided_by: "owner-uuid", requested_by: "agent:sara", payload_hash: payloadHash({ a: 1, b: 2 }), ...o });

test("every sensitive action requires an approval; a read does not", () => {
  for (const a of SENSITIVE_ACTIONS) assert.equal(requiresApproval(a), true, a);
  assert.equal(requiresApproval("otp_delivery_daily.read"), false);
  assert.equal(requiresApproval("external.anything"), true);
});
test("no approval / pending / rejected / wrong action => blocked", () => {
  const p = { a: 1, b: 2 };
  assert.equal(canExecute({ actionType: "refund.issue", payload: p, approval: null }).error, "APPROVAL_REQUIRED");
  assert.equal(canExecute({ actionType: "refund.issue", payload: p, approval: approved({ status: "pending" }) }).error, "APPROVAL_NOT_APPROVED");
  assert.equal(canExecute({ actionType: "refund.issue", payload: p, approval: approved({ status: "rejected" }) }).error, "APPROVAL_NOT_APPROVED");
  assert.equal(canExecute({ actionType: "wallet.credit", payload: p, approval: approved() }).error, "APPROVAL_ACTION_MISMATCH");
});
test("Sara/agents cannot approve their own requests", () => {
  for (const who of ["sara", "agent:e1", "dalia", "ai-worker", "system"]) assert.equal(canExecute({ actionType: "refund.issue", payload: { a: 1, b: 2 }, approval: approved({ decided_by: who }) }).error, "APPROVAL_NOT_BY_HUMAN", who);
  assert.equal(canExecute({ actionType: "refund.issue", payload: { a: 1, b: 2 }, approval: approved({ decided_by: null }) }).error, "APPROVAL_NOT_BY_HUMAN");
});
test("approval is bound to the exact payload, single use, and can expire", () => {
  assert.equal(canExecute({ actionType: "refund.issue", payload: { a: 1, b: 3 }, approval: approved() }).error, "APPROVAL_PAYLOAD_MISMATCH");
  assert.equal(canExecute({ actionType: "refund.issue", payload: { b: 2, a: 1 }, approval: approved() }).allowed, true); // key order irrelevant
  assert.equal(canExecute({ actionType: "refund.issue", payload: { a: 1, b: 2 }, approval: approved({ executed_at: "2026-12-16" }) }).error, "APPROVAL_ALREADY_USED");
  assert.equal(canExecute({ actionType: "refund.issue", payload: { a: 1, b: 2 }, approval: approved({ expires_at: "2020-01-01T00:00:00Z" }) }).error, "APPROVAL_EXPIRED");
});

const emp = (o = {}) => ({ id: "e1", company: "code-empire", qualification: "QUALIFIED", permissions: ["otp.aggregate.read"], ...o });
const env = { WORKFORCE_BRIDGE_SECRET: "x".repeat(32) };
const mk = (extra = {}) => { const log = []; const sent = []; const api = createOtpIntegration({ env, transport: async r => { sent.push(r); return { rows: [] }; }, audit: async e => { log.push(e); }, ...extra }); return { api, log, sent }; };

test("unknown operations (e.g. sending a real OTP or crediting a wallet) are rejected, never forwarded", async () => {
  const { api, sent, log } = mk();
  for (const op of ["otp.send_real", "wallet.credit", "made.up"]) {
    const r = await api.call({ employee: emp(), company: "code-empire", operation: op, idempotencyKey: "key-000001" });
    assert.equal(r.ok, false);
  }
  assert.equal(sent.length, 0); assert.equal(log.length, 3);
});
test("unqualified employee, missing permission and other company are blocked before any transport call", async () => {
  const { api, sent } = mk();
  const base = { company: "code-empire", operation: "otp_delivery_daily.read", idempotencyKey: "key-000001" };
  assert.equal((await api.call({ ...base, employee: emp({ qualification: "TRAINING" }) })).error, "EMPLOYEE_NOT_QUALIFIED");
  assert.equal((await api.call({ ...base, employee: emp({ permissions: [] }) })).error, "PERMISSION_DENIED");
  assert.equal((await api.call({ ...base, employee: emp({ company: "other" }) })).error, "COMPANY_MISMATCH");
  assert.equal(sent.length, 0);
});
test("without WORKFORCE_BRIDGE_SECRET or transport nothing is sent (NOT_CONFIGURED)", async () => {
  const a = createOtpIntegration({ env: {}, transport: async () => { throw new Error("must not run"); } });
  assert.equal((await a.call({ employee: emp(), company: "code-empire", operation: "otp_delivery_daily.read", idempotencyKey: "key-000001" })).error, "NOT_CONFIGURED");
  const b = createOtpIntegration({ env, transport: null });
  assert.equal((await b.call({ employee: emp(), company: "code-empire", operation: "otp_delivery_daily.read", idempotencyKey: "key-000001" })).error, "NOT_CONFIGURED");
});
test("authorized read is signed, audited, returns evidence, and a repeat with the same key does not call upstream twice", async () => {
  const { api, sent, log } = mk();
  const a = { employee: emp(), company: "code-empire", operation: "provider_health_latest.read", idempotencyKey: "key-000001", params: { day: "2026-12-15" } };
  const r1 = await api.call(a), r2 = await api.call(a);
  assert.equal(r1.ok, true); assert.equal(r1.evidence.source, OPERATIONS["provider_health_latest.read"].source);
  assert.equal(r2.duplicate, true); assert.equal(sent.length, 1);
  const h = sent[0].headers;
  assert.equal(h["x-wf-signature"], signRequest(env.WORKFORCE_BRIDGE_SECRET, { timestamp: h["x-wf-timestamp"], nonce: h["x-wf-nonce"], operation: a.operation, body: a.params }));
  assert.ok(!JSON.stringify(log).includes(env.WORKFORCE_BRIDGE_SECRET) && !JSON.stringify(sent).includes(env.WORKFORCE_BRIDGE_SECRET));
  assert.deepEqual(log.map(l => l.outcome), ["ok", "duplicate"]);
});
test("upstream failure returns a safe error without echoing upstream text and is not cached", async () => {
  let n = 0; const log = [];
  const api = createOtpIntegration({ env, transport: async () => { n++; throw Object.assign(new Error("secret row value 12345"), { name: "FetchError" }); }, audit: async e => log.push(e) });
  const a = { employee: emp(), company: "code-empire", operation: "ticket_status_summary.read", idempotencyKey: "key-000001" };
  const r = await api.call(a); assert.equal(r.error, "UPSTREAM_UNAVAILABLE"); assert.ok(!JSON.stringify(r).includes("12345"));
  await api.call(a); assert.equal(n, 2);
});
test("the missing capabilities are documented rather than invented", () => { assert.ok(MISSING.length >= 4); assert.ok(Object.values(OPERATIONS).every(o => o.readOnly)); });
