// Training Orchestrator: a deterministic state machine over PERSISTED facts (tasks, runs, completions, audit events).
// It holds no state of its own, so it resumes correctly after a crash/restart/browser close: the next step is always
// recomputed from the database. Exactly one step is handed out at a time, and only to the lease holder (see lease helpers).
import { buildTrainingPlan, getTrainingProgress } from "./training.js";

export const QUEUE_LIMITS = Object.freeze({ maxRunFailuresPerModule: 3, maxReviewFailuresPerModule: 3, retryCooldownMs: 20000, leaseTtlMs: 150000, runStaleMs: 180000 });

// Priority = operational criticality of OTPProvider roles. Ids are verified against the database before use; unknown ids sort last by name.
export const PRIORITY_IDS = Object.freeze(["e0", "e5", "e6", "e7", "e1", "e2", "agent_otp_multilingual_support", "e4", "e8", "e9", "e11", "ce-backend", "e15"]);
const isReviewer = (a) => /^ai-reviewer/i.test(String(a?.id || ""));

export function orderEmployees(employees = []) {
  const rank = (a) => { const i = PRIORITY_IDS.indexOf(a.id); return i < 0 ? PRIORITY_IDS.length : i; };
  return employees.filter((a) => a && a.status === "active" && !isReviewer(a)).slice().sort((a, b) => rank(a) - rank(b) || String(a.name).localeCompare(String(b.name), "ar") || String(a.id).localeCompare(String(b.id)));
}

export const moduleTaskTitle = (m) => "تدريب " + m.id + " — " + m.title;
export const requestIdFor = (agentId, moduleId, attempt) => `train_${agentId}_${moduleId}_${attempt}`;

/**
 * @param employees [{id,name,role,department,status,training}]
 * @param tasks     [{id,agent_id,title,status,created_at}]   (training tasks only)
 * @param runs      [{id,task_id,status,error,started_at,finished_at}]
 * @param failedReviewRunIds Set<string> of run ids whose independent review did NOT pass
 * @param windowStart  ms timestamp of the owner's latest authorization/resume. The retry budget (3 failed runs / 3 failed
 *                     reviews per module) is counted from there, so an explicit owner decision grants a fresh, still
 *                     bounded budget. History is never hidden: attempts keep their numbering and nothing is deleted.
 */
export function nextStep({ employees, tasks = [], runs = [], failedReviewRunIds = new Set(), paused = false, now = Date.now(), limits = QUEUE_LIMITS, windowStart = null }) {
  const ordered = orderEmployees(employees);
  const summary = [];
  let step = null;
  for (const e of ordered) {
    const plan = buildTrainingPlan(e), progress = getTrainingProgress(e.training || {}, plan);
    const done = new Set(((e.training?.moduleCompletions) || []).map((c) => c.moduleId));
    // only verified completions count as done (same validator as the progress percentage)
    const verifiedDone = new Set(plan.modules.filter((m) => done.has(m.id)).map((m) => m.id));
    const row = { agentId: e.id, name: e.name, completedModules: progress.completedModules, totalModules: progress.totalModules, practicalPercent: progress.practicalPercent, state: "pending", moduleId: null, reason: null };
    if (e.training?.suspension?.active) { row.state = "suspended"; summary.push(row); continue; }
    const mod = plan.modules.find((m) => !(verifiedDone.has(m.id) && countsAsDone(e.training, m.id, plan)));
    if (!mod) {
      if (e.training?.qualificationState === "QUALIFIED" || e.training?.ownerApproval) row.state = "qualified";
      else if (e.training?.finalReview?.passed === true) { row.state = "await_owner"; row.reason = "ينتظر اعتماد المالك الصريح"; }
      else { row.state = "final_review"; if (!step && !paused) step = { action: "final_review", agentId: e.id, name: e.name }; }
      summary.push(row); continue;
    }
    row.moduleId = mod.id;
    const mine = tasks.filter((t) => t.agent_id === e.id && t.title === moduleTaskTitle(mod)).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const runsOf = (t) => runs.filter((r) => r.task_id === t.id);
    const inWindow = (r) => windowStart == null || Date.parse(r.started_at) >= windowStart;
    const failedRuns = mine.reduce((n, t) => n + runsOf(t).filter((r) => r.status === "failed" && inWindow(r)).length, 0);
    const failedReviews = mine.reduce((n, t) => n + runsOf(t).filter((r) => failedReviewRunIds.has(r.id) && inWindow(r)).length, 0);
    const latest = mine[mine.length - 1] || null;
    const attempt = mine.length;
    let s = null;
    if (failedRuns >= limits.maxRunFailuresPerModule || failedReviews >= limits.maxReviewFailuresPerModule) {
      row.state = "halted"; row.reason = failedReviews >= limits.maxReviewFailuresPerModule ? "لم تجتز المراجعة المستقلة بعد " + failedReviews + " محاولات؛ يلزم تدخل المالك" : "فشل التشغيل " + failedRuns + " مرات؛ يلزم تدخل المالك";
    } else if (!latest) {
      s = { action: "create_task", agentId: e.id, name: e.name, moduleId: mod.id, requestId: requestIdFor(e.id, mod.id, 1), attempt: 1 };
    } else {
      const lr = runsOf(latest).sort((a, b) => String(a.started_at).localeCompare(String(b.started_at)));
      const last = lr[lr.length - 1] || null;
      const reviewedFailed = last && failedReviewRunIds.has(last.id);
      if (latest.status === "queued") s = { action: "run", agentId: e.id, name: e.name, moduleId: mod.id, taskId: latest.id };
      else if (latest.status === "in_progress" && last?.status === "running" && now - Date.parse(last.started_at) < limits.runStaleMs) { row.state = "busy"; row.reason = "تشغيل جارٍ"; }
      else if (latest.status === "in_progress") s = { action: "requeue", agentId: e.id, name: e.name, moduleId: mod.id, taskId: latest.id, reason: "RUN_ABANDONED" };
      else if (latest.status === "completed" && last?.status === "completed" && !reviewedFailed) s = { action: "review", agentId: e.id, name: e.name, moduleId: mod.id, taskId: latest.id, runId: last.id };
      else if (latest.status === "completed" && reviewedFailed) s = { action: "create_task", agentId: e.id, name: e.name, moduleId: mod.id, requestId: requestIdFor(e.id, mod.id, attempt + 1), attempt: attempt + 1 };
      else if (latest.status === "blocked") {
        const wait = last?.finished_at ? limits.retryCooldownMs - (now - Date.parse(last.finished_at)) : 0;
        if (wait > 0) { row.state = "cooldown"; row.retryAfterMs = wait; row.reason = "انتظار قبل إعادة المحاولة"; }
        else s = { action: "requeue", agentId: e.id, name: e.name, moduleId: mod.id, taskId: latest.id, reason: last?.error || "BLOCKED" };
      } else { row.state = "unknown"; row.reason = "حالة مهمة غير متوقعة: " + latest.status; }
    }
    if (s) { row.state = "next_" + s.action; if (!step && !paused) step = s; }
    summary.push(row);
  }
  if (paused) return { step: { action: "paused" }, summary };
  // One employee at a time: while any run is live nothing else is handed out (even for other employees).
  const live = summary.find((r) => r.state === "busy");
  if (live) return { step: { action: "wait", agentId: live.agentId, retryAfterMs: 5000, reason: live.reason }, summary };
  if (step) return { step, summary };
  const busy = summary.find((r) => r.state === "cooldown");
  if (busy) return { step: { action: "wait", agentId: busy.agentId, retryAfterMs: busy.retryAfterMs || 5000, reason: busy.reason }, summary };
  const halted = summary.filter((r) => r.state === "halted"), waitingOwner = summary.filter((r) => r.state === "await_owner");
  return { step: { action: halted.length ? "halted" : waitingOwner.length ? "await_owner" : "idle", agentIds: (halted.length ? halted : waitingOwner).map((r) => r.agentId) }, summary };
}

// A module is done only if progress validation accepts its completion (reviewer, rubric>=80, 3 cases, unique task/run).
function countsAsDone(training, moduleId, plan) {
  const only = { ...training, moduleCompletions: (training.moduleCompletions || []).filter((c) => c.moduleId === moduleId) };
  return getTrainingProgress(only, plan).completedModules === 1;
}

// ---- lease (pure helpers; the atomic compare-and-set itself is a single SQL statement in the handler) ----
export const queueKey = (company, project) => `__training_queue__:${company}:${project}`;
export function leaseHeld(state, holder, now = Date.now()) {
  const l = state?.lease; if (!l || !l.expiresAt) return false;
  return Date.parse(l.expiresAt) > now && l.holder !== holder;
}
