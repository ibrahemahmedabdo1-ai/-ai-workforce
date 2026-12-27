// Automated training worker endpoint (Preview only). One request = at most ONE training step, then it returns.
// Identity: GitHub OIDC of .github/workflows/training-worker.yml on the feature branch (see training-worker-auth.js).
// Authorization: the owner must have enabled automatic training in the UI (bounded time window); otherwise nothing runs.
// It never uses or receives the owner access code and can never call training.owner.approve.
import { neon } from "../../api/_lib/neon-timed.js";
import { TRAINING_WORKER, isPreviewRuntime, verifyTrainingWorkerToken } from "../../api/_lib/training-worker-auth.js";
import { readState, claimWorkerSeq, autoTrainingActive, isPreviewDatabase, touchWorkerHeartbeat } from "../../api/_lib/training-queue-db.js";

export const config = { maxDuration: 60 };
const T = TRAINING_WORKER;
const done = (res, status, body) => res.status(status).json(body);

async function realInvoke(name, body) {
  const mod = (await (name === "ai-reviewer" ? import("./ai-reviewer.js") : import("./workforce.js"))).default;
  const req = { method: "POST", headers: {}, body: { companyId: T.company, ...body }, trainingWorker: { verified: true } };
  let status = 200, out = null;
  const res = { setHeader() {}, status(c) { status = c; return this; }, json(o) { out = o; return this; }, end() { return this; } };
  await mod(req, res);
  return { status, body: out };
}

export function createHandler({ invoke = realInvoke, verifyToken = verifyTrainingWorkerToken, makeSql = () => neon(process.env.WORKFORCE_DATABASE_URL), env = process.env } = {}) {
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "POST") return done(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED" });
    if (!isPreviewRuntime(env)) return done(res, 403, { ok: false, error: "PREVIEW_ONLY" });
    const identity = await verifyToken(req.headers?.authorization);
    if (!identity) return done(res, 401, { ok: false, error: "WORKER_IDENTITY_REQUIRED" });
    if (!env.WORKFORCE_DATABASE_URL) return done(res, 503, { ok: false, error: "DATABASE_NOT_CONFIGURED" });
    const seq = Number(req.body?.seq);
    if (!Number.isInteger(seq) || seq < 1 || seq > 100000) return done(res, 400, { ok: false, error: "SEQ_REQUIRED" });
    const sql = makeSql(); const company = T.company, projectId = T.project, holder = `worker:${identity.runId}:${identity.attempt}`;
    // DB identity is verified on EVERY request, not just at deploy time.
    if (!(await isPreviewDatabase(sql, company))) return done(res, 403, { ok: false, error: "NOT_PREVIEW_DATABASE" });
    const owners = await sql`SELECT id FROM wf_users WHERE role='owner' AND status='active' ORDER BY created_at LIMIT 2`;
    if (owners.length !== 1) return done(res, 503, { ok: false, error: "OWNER_MAPPING_INVALID" });
    const actor = owners[0].id;
    const audit = (event, details) => sql`INSERT INTO wf_audit_events(company_id,actor_id,actor_type,event_type,resource_type,resource_id,details) VALUES(${company},${actor},'training_worker',${event},'project',${projectId},${JSON.stringify({ ghRun: identity.runId, seq, ...details })}::jsonb)`;

    await touchWorkerHeartbeat(sql, { company, projectId, runId: identity.runId }).catch(() => {});
    const state = await readState(sql, { company, projectId });
    if (!autoTrainingActive(state)) return done(res, 200, { ok: true, step: { action: "await_owner_authorization", retryAfterMs: 30000, reason: "لم يفوّض المالك التدريب التلقائي (أو انتهت مدة التفويض)." } });
    if (!(await claimWorkerSeq(sql, { company, projectId, runId: identity.runId, seq }))) {
      await audit("training.worker.replay_rejected", {});
      return done(res, 409, { ok: false, error: "REPLAYED_OR_STALE_REQUEST" });
    }
    const call = async (name, body) => { if (!T.allowedActions.includes(body.action)) throw new Error("ACTION_NOT_ALLOWED"); return invoke(name, body); };
    const base = { projectId, holder };
    let step = {}, outcome = {};
    try {
      const next = await call("workforce", { ...base, action: "training.queue.next" });
      if (next.status !== 200) { await audit("training.worker.failed", { stage: "next", status: next.status, error: next.body?.error }); return done(res, 200, { ok: false, step: { action: "error", retryAfterMs: 20000 }, error: next.body?.error || "QUEUE_ERROR" }); }
      step = next.body.step || {};
      if (!["create_task", "run", "requeue", "review", "final_review"].includes(step.action)) {
        if (step.action !== "lease_busy") await call("workforce", { ...base, action: "training.queue.release" }).catch(() => {});
        return done(res, 200, { ok: true, step });
      }
      if (step.action === "create_task") {
        const snap = await call("workforce", { action: "training.snapshot", agentId: step.agentId });
        const m = (snap.body?.plan?.modules || []).find((x) => x.id === step.moduleId);
        if (!m) throw new Error("MODULE_NOT_IN_PLAN");
        outcome = await call("workforce", { action: "task.create", requestId: step.requestId, agentId: step.agentId, projectId, title: `تدريب ${m.id} — ${m.title}`, description: `${m.exercise}\n\nمعيار القبول: ${m.acceptance}`, priority: "normal", practice: true });
      } else if (step.action === "run") {
        outcome = await call("workforce", { action: "task.run", id: step.taskId });
      } else if (step.action === "requeue") {
        outcome = await call("workforce", { ...base, action: "training.queue.requeue", taskId: step.taskId, reason: step.reason });
      } else if (step.action === "review") {
        outcome = await call("ai-reviewer", { action: "training.module.review", agentId: step.agentId, moduleId: step.moduleId, taskId: step.taskId, runId: step.runId });
        // A review that cannot cite the evidence (409 AI_REVIEW_CITATION_INVALID, after the reviewer's own bounded repair) is a failed review
        // attempt, not something to re-ask forever: it consumes the bounded budget and leads to a new attempt or a halt for the owner.
        const citationInvalid = outcome.status === 409 && outcome.body?.error === "AI_REVIEW_CITATION_INVALID";
        if ((outcome.status === 200 && outcome.body?.passed === false) || citationInvalid) await call("workforce", { ...base, action: "training.queue.report", outcome: "review_failed", runId: step.runId, agentId: step.agentId, moduleId: step.moduleId, score: outcome.body?.rubric?.score });
      } else {
        outcome = await call("ai-reviewer", { action: "training.assessment.review", agentId: step.agentId });
      }
      await call("workforce", { ...base, action: "training.queue.release" }).catch(() => {});
      const info = { step: step.action, agentId: step.agentId || null, moduleId: step.moduleId || null, status: outcome.status, passed: outcome.body?.passed ?? null, error: outcome.body?.error || outcome.body?.reason || null, score: outcome.body?.rubric?.score ?? null };
      await audit("training.worker.step", info);
      return done(res, 200, { ok: true, step: { action: "done_step", did: info.step, agentId: info.agentId, moduleId: info.moduleId, status: info.status, passed: info.passed, error: info.error, retryAfterMs: 1500 } });
    } catch (e) {
      await call("workforce", { ...base, action: "training.queue.release" }).catch(() => {});
      await audit("training.worker.failed", { step: step.action || null, error: String(e?.message || e).slice(0, 120) }).catch(() => {});
      return done(res, 200, { ok: false, step: { action: "error", retryAfterMs: 20000 }, error: "WORKER_STEP_FAILED" });
    }
  };
}
export default createHandler();
