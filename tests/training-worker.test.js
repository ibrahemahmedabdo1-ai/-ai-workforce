import "./helpers/ensure-module-mocks.js";
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createSign } from "node:crypto";
import { TRAINING_WORKER as T, verifyTrainingWorkerToken, workerMayCall, isPreviewRuntime } from "../api/_lib/training-worker-auth.js";
import { createHandler } from "../server/handlers/training-worker.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1" };
const NOW = 1_800_000_000;
const goodClaims = () => ({ iss: T.issuer, aud: T.audience, repository: T.repository, ref: T.refs[0], workflow_ref: `${T.repository}/${T.workflowFile}@${T.refs[0]}`, event_name: "push", exp: NOW + 300, iat: NOW - 5, run_id: "9001", run_attempt: "1", sub: "repo:x" });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(over = {}, { kid = "k1", key = privateKey } = {}) {
  const head = b64({ alg: "RS256", kid, typ: "JWT" }), body = b64({ ...goodClaims(), ...over });
  const sig = createSign("RSA-SHA256").update(head + "." + body).sign(key).toString("base64url");
  return `Bearer ${head}.${body}.${sig}`;
}
const verify = (h) => verifyTrainingWorkerToken(h, { getJwks: async () => [jwk], nowSec: NOW });

test("worker identity: a correct token for the exact workflow/branch/audience is accepted", async () => {
  const id = await verify(token());
  assert.equal(id.runId, "9001"); assert.equal(id.ref, "refs/heads/feat/sara-dalia-3d-world");
});
test("worker identity: wrong audience, repo, branch, workflow, event, expiry, age or signature are all refused", async () => {
  const bad = [{ aud: "https://ai-workforce-free.vercel.app" }, { repository: "evil/repo" }, { ref: "refs/heads/main", workflow_ref: `${T.repository}/${T.workflowFile}@refs/heads/main` },
    { workflow_ref: `${T.repository}/.github/workflows/worker-scheduler.yml@${T.refs[0]}` }, { event_name: "schedule" }, { exp: NOW - 1 }, { iat: NOW - 601 }, { iat: NOW + 120 }, { run_id: "" }];
  for (const o of bad) assert.equal(await verify(token(o)), null, JSON.stringify(o));
  const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  assert.equal(await verify(token({}, { key: other })), null);          // forged signature
  assert.equal(await verify(token({}, { kid: "unknown" })), null);      // unknown key id
  assert.equal(await verify("Bearer a.b.c"), null); assert.equal(await verify(""), null);
  assert.equal(await verify("Bearer " + process.env.WORKFORCE_ACCESS_CODE), null); // the owner code is not an identity here
});
test("worker permissions: owner approval and unknown actions are never allowed, and only a verified worker object counts", () => {
  const w = { trainingWorker: { verified: true } };
  assert.equal(workerMayCall(w, "training.owner.approve", ["training.owner.approve"]), false);
  assert.equal(workerMayCall(w, "training.queue.authorize", ["training.queue.authorize"]), false);   // only the owner can authorize
  assert.equal(workerMayCall(w, "agent.create", ["agent.create"]), false);
  assert.equal(workerMayCall(w, "task.run", ["task.run"]), true);
  assert.equal(workerMayCall({}, "task.run", ["task.run"]), false);
  assert.equal(workerMayCall({ trainingWorker: { verified: "true" } }, "task.run", ["task.run"]), false);
  assert.equal(workerMayCall({ headers: { "x-training-worker": "1" }, body: { trainingWorker: { verified: true } } }, "task.run", ["task.run"]), false);
  assert.ok(!T.allowedActions.includes("training.owner.approve"));
});
test("worker is Preview-only", () => { assert.equal(isPreviewRuntime({ VERCEL_ENV: "production" }), false); assert.equal(isPreviewRuntime({}), false); assert.equal(isPreviewRuntime({ VERCEL_ENV: "preview" }), true); });

// ---- handler behaviour with an in-memory fake database ----
function fakeDb({ preview = true, auth = true, seqOk = [true] } = {}) {
  const log = [];
  const sql = (strings, ...v) => {
    const q = strings.join("?"); log.push(q.replace(/\s+/g, " ").slice(0, 60));
    if (q.includes("FROM wf_agent_profiles") && q.includes("ai-reviewer-practical")) return Promise.resolve([{ n: preview ? 2 : 0 }]);
    if (q.includes("FROM wf_users")) return Promise.resolve([{ id: "11111111-1111-4111-8111-111111111111" }]);
    if (q.includes("SELECT description FROM wf_tasks")) return Promise.resolve([{ description: JSON.stringify(auth ? { autoTraining: { enabled: true, expiresAt: new Date(Date.now() + 3600_000).toISOString() } } : {}) }]);
    if (q.includes("UPDATE wf_tasks SET description") && !q.includes("RETURNING")) return Promise.resolve([]);   // heartbeat
    if (q.includes("UPDATE wf_tasks SET description")) return Promise.resolve(seqOk.shift() ?? true ? [{ id: "q" }] : []);
    if (q.includes("INSERT INTO wf_audit_events")) { audits.push(v[2] ?? q); return Promise.resolve([]); }
    return Promise.resolve([]);
  };
  const audits = []; sql.audits = audits; sql.log = log; return sql;
}
const mkRes = () => ({ code: 200, body: null, setHeader() {}, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } });
const env = { VERCEL_ENV: "preview", WORKFORCE_DATABASE_URL: "postgres://fake" };
async function run({ sql = fakeDb(), invoke, headers = { authorization: token() }, body = { seq: 1 }, e = env, verifyToken } = {}) {
  const calls = []; const inv = invoke || (async (n, b) => { calls.push([n, b.action]); return { status: 200, body: { step: { action: "idle" } } }; });
  const h = createHandler({ invoke: async (n, b) => { calls.push([n, b.action]); return inv(n, b); }, makeSql: () => sql, env: e, verifyToken: verifyToken || verify });
  const res = mkRes(); await h({ method: "POST", headers, body }, res); return { res, calls, sql };
}
test("handler: refuses outside Preview, without identity, with a bad seq, and on a non-Preview database", async () => {
  assert.equal((await run({ e: { ...env, VERCEL_ENV: "production" } })).res.code, 403);
  assert.equal((await run({ headers: {} })).res.code, 401);
  assert.equal((await run({ body: { seq: 0 } })).res.code, 400);
  const r = await run({ sql: fakeDb({ preview: false }) }); assert.equal(r.res.code, 403); assert.equal(r.res.body.error, "NOT_PREVIEW_DATABASE"); assert.equal(r.calls.length, 0);
});
test("handler: without the owner's authorization nothing is executed", async () => {
  const r = await run({ sql: fakeDb({ auth: false }) });
  assert.equal(r.res.body.step.action, "await_owner_authorization"); assert.equal(r.calls.length, 0);
});
test("handler: a replayed/stale request is rejected, audited and executes nothing", async () => {
  const r = await run({ sql: fakeDb({ seqOk: [false] }) });
  assert.equal(r.res.code, 409); assert.equal(r.res.body.error, "REPLAYED_OR_STALE_REQUEST"); assert.equal(r.calls.length, 0);
});
test("handler: exactly one step per request, only allowed actions, lease released, and every step audited", async () => {
  const sql = fakeDb(); const calls = [];
  const invoke = async (n, b) => { calls.push([n, b.action]);
    if (b.action === "training.queue.next") return { status: 200, body: { step: { action: "review", agentId: "e5", moduleId: "M01", taskId: "t1", runId: "r1" } } };
    if (b.action === "training.module.review") return { status: 200, body: { passed: false, rubric: { score: 61 } } };
    return { status: 200, body: { ok: true } }; };
  const r = await run({ sql, invoke });
  assert.deepEqual(calls.map((c) => c[1]), ["training.queue.next", "training.module.review", "training.queue.report", "training.queue.release"]);
  assert.ok(calls.every((c) => T.allowedActions.includes(c[1])));
  assert.equal(r.res.body.step.action, "done_step"); assert.equal(r.res.body.step.passed, false);
  assert.ok(sql.log.some((l) => l.includes("INSERT INTO wf_audit_events")));
});
test("handler: the worker cannot approve itself — even a tampered step cannot reach owner approval", async () => {
  const calls = [];
  const invoke = async (n, b) => { calls.push(b.action); return { status: 200, body: { step: { action: "await_owner", agentIds: ["e5"] } } }; };
  const r = await run({ invoke });
  assert.ok(!calls.includes("training.owner.approve")); assert.equal(r.res.body.step.action, "await_owner");
});

// ---- the real handlers still refuse a worker for everything outside its list ----
process.env.WORKFORCE_DATABASE_URL = "postgres://fake"; process.env.GEMINI_API_KEY = "fake"; process.env.WORKFORCE_ACCESS_CODE = "owner-code-xyz";
const { default: reviewer } = await import("../server/handlers/ai-reviewer.js");
const { default: workforce } = await import("../server/handlers/workforce.js");
const call = async (h, body, req = {}) => { const res = mkRes(); await h({ method: "POST", headers: {}, body, ...req }, res); return res; };
test("real handlers: owner approval, authorization and unknown actions refuse a worker with 401", async () => {
  const w = { trainingWorker: { verified: true } };
  assert.equal((await call(reviewer, { action: "training.owner.approve", agentId: "e5" }, w)).code, 401);
  assert.equal((await call(workforce, { action: "training.queue.authorize", projectId: "proj-otpprovider" }, w)).code, 401);
  assert.equal((await call(workforce, { action: "agent.create" }, w)).code, 401);
  assert.equal((await call(workforce, { action: "training.queue.next" }, {})).code, 401);
  assert.equal((await call(reviewer, { action: "training.module.review" }, { headers: { "x-workforce-access-code": "wrong" } })).code, 401);
});

test("handler: an unciteable AI review (409 AI_REVIEW_CITATION_INVALID) is recorded as a failed attempt instead of being re-asked forever", async () => {
  const calls = [];
  const invoke = async (n, b) => { calls.push(b.action);
    if (b.action === "training.queue.next") return { status: 200, body: { step: { action: "review", agentId: "e9", moduleId: "M04", taskId: "t", runId: "r" } } };
    if (b.action === "training.module.review") return { status: 409, body: { ok: false, error: "AI_REVIEW_CITATION_INVALID" } };
    return { status: 200, body: { ok: true } }; };
  await run({ invoke });
  assert.ok(calls.includes("training.queue.report"));
  const other = [];
  const inv2 = async (n, b) => { other.push(b.action);
    if (b.action === "training.queue.next") return { status: 200, body: { step: { action: "review", agentId: "e9", moduleId: "M04", taskId: "t", runId: "r" } } };
    if (b.action === "training.module.review") return { status: 409, body: { ok: false, error: "TRAINING_RUN_NOT_VERIFIED" } };
    return { status: 200, body: { ok: true } }; };
  await run({ invoke: inv2 });
  assert.ok(!other.includes("training.queue.report"));   // other 409s (e.g. evidence not verified) are not counted as review failures
});
