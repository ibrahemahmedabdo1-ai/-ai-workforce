// Database side of the training queue. No new tables: lease + pause flag live in one synthetic wf_tasks row per company/project.
import { QUEUE_LIMITS, queueKey } from "./training-orchestrator.js";

const TITLE = "تدريب M%";

export async function loadQueueInput(sql, { company, projectId }) {
  const employees = await sql`SELECT a.id,a.name,a.role,a.department,a.status,a.instructions,p.profile_json->'training' AS training FROM wf_agents a LEFT JOIN wf_agent_profiles p ON p.agent_id=a.id AND p.company_id=a.company_id WHERE a.company_id=${company} AND a.project_id=${projectId} AND a.status='active'`;
  const tasks = await sql`SELECT id,agent_id,title,status,created_at FROM wf_tasks WHERE company_id=${company} AND project_id=${projectId} AND title LIKE ${TITLE} ORDER BY created_at`;
  const runs = await sql`SELECT r.id,r.task_id,r.status,r.error,r.started_at,r.finished_at,COALESCE(r.output->>'model',r.output->'attempts'->-1->>'model') AS model,jsonb_array_length(CASE WHEN jsonb_typeof(r.evidence)='array' THEN r.evidence ELSE '[]'::jsonb END) AS evidence_count FROM wf_runs r JOIN wf_tasks t ON t.id=r.task_id AND t.company_id=r.company_id WHERE r.company_id=${company} AND t.project_id=${projectId} AND t.title LIKE ${TITLE}`;
  const failed = await sql`SELECT resource_id FROM wf_audit_events WHERE company_id=${company} AND event_type='training.queue.review_failed'`;
  const state = await readState(sql, { company, projectId });
  return { employees, tasks, runs: runs.map(iso), failedReviewRunIds: new Set(failed.map((r) => String(r.resource_id))), state };
}
const iso = (r) => ({ ...r, started_at: r.started_at ? new Date(r.started_at).toISOString() : null, finished_at: r.finished_at ? new Date(r.finished_at).toISOString() : null });

export async function readState(sql, { company, projectId }) {
  const rows = await sql`SELECT description FROM wf_tasks WHERE id=${queueKey(company, projectId)} AND company_id=${company} AND status='queue_state' LIMIT 1`;
  try { return rows[0] ? JSON.parse(rows[0].description || "{}") : {}; } catch { return {}; }
}

// Queue state is one synthetic wf_tasks row (status 'queue_state', no agent, no project) so no DDL and no FK problems.
// due_at mirrors the lease expiry so the compare-and-set below is a plain timestamp comparison done by the database.
/** Atomic compare-and-set. Returns the lease when this holder owns it, or null when another live holder does. */
export async function acquireLease(sql, { company, projectId, holder, owner, ttlMs = QUEUE_LIMITS.leaseTtlMs, now = Date.now() }) {
  const key = queueKey(company, projectId);
  const lease = { holder, acquiredAt: new Date(now).toISOString(), expiresAt: new Date(now + ttlMs).toISOString() };
  const doc = JSON.stringify({ lease });
  const rows = await sql`INSERT INTO wf_tasks(id,company_id,title,description,status,priority,created_by,due_at) VALUES(${key},${company},'training_queue_state',${doc},'queue_state','low',${owner},${lease.expiresAt})
    ON CONFLICT (id) DO UPDATE SET description=(COALESCE(NULLIF(wf_tasks.description,'')::jsonb,'{}'::jsonb) || ${doc}::jsonb)::text, due_at=${lease.expiresAt}, updated_at=now()
    WHERE wf_tasks.company_id=${company} AND wf_tasks.status='queue_state'
      AND ( COALESCE(NULLIF(wf_tasks.description,'')::jsonb,'{}'::jsonb)->'lease'->>'holder' IS NULL
         OR COALESCE(NULLIF(wf_tasks.description,'')::jsonb,'{}'::jsonb)->'lease'->>'holder'=${holder}
         OR wf_tasks.due_at < now() )
    RETURNING id`;
  return rows.length ? lease : null;
}

export async function holdsLease(sql, { company, projectId, holder }) {
  const st = await readState(sql, { company, projectId });
  return Boolean(st.lease && st.lease.holder === holder && Date.parse(st.lease.expiresAt) > Date.now());
}

export async function releaseLease(sql, { company, projectId, holder }) {
  const key = queueKey(company, projectId);
  await sql`UPDATE wf_tasks SET description=(description::jsonb - 'lease')::text, due_at=NULL, updated_at=now() WHERE id=${key} AND company_id=${company} AND status='queue_state' AND description::jsonb->'lease'->>'holder'=${holder}`;
}

export async function setPaused(sql, { company, projectId, paused, by, owner }) {
  const key = queueKey(company, projectId);
  const now = new Date().toISOString();
  // An explicit owner resume opens a fresh bounded retry window; historical attempts remain intact.
  const doc = JSON.stringify(paused
    ? { paused: true, pausedBy: by, pausedAt: now }
    : { paused: false, pausedBy: null, pausedAt: null, resumedAt: now });
  await sql`INSERT INTO wf_tasks(id,company_id,title,description,status,priority,created_by) VALUES(${key},${company},'training_queue_state',${doc},'queue_state','low',${owner})
    ON CONFLICT (id) DO UPDATE SET description=(COALESCE(NULLIF(wf_tasks.description,'')::jsonb,'{}'::jsonb) || ${doc}::jsonb)::text, updated_at=now() WHERE wf_tasks.company_id=${company} AND wf_tasks.status='queue_state'`;
}

/** Requeue a stuck/blocked training task and close an abandoned run. Both statements are conditional and company-scoped. */
export async function requeueTask(sql, { company, projectId, taskId }) {
  await sql`UPDATE wf_runs SET status='failed',error='RUN_ABANDONED',finished_at=now() WHERE company_id=${company} AND task_id=${taskId} AND status='running' AND started_at < now() - (${Math.round(QUEUE_LIMITS.runStaleMs / 1000)} * interval '1 second')`;
  return sql`UPDATE wf_tasks SET status='queued',updated_at=now() WHERE id=${taskId} AND company_id=${company} AND project_id=${projectId} AND title LIKE ${TITLE} AND status IN ('blocked','in_progress') AND NOT EXISTS (SELECT 1 FROM wf_runs r WHERE r.task_id=${taskId} AND r.company_id=${company} AND r.status='running') RETURNING id`;
}

/** Read-only per-employee monitor rows built only from persisted facts (never invented). */
export function monitorRows({ summary, employees, tasks, runs }) {
  const byEmp = new Map(employees.map((e) => [e.id, e]));
  return summary.map((row) => {
    const taskIds = new Set(tasks.filter((t) => t.agent_id === row.agentId).map((t) => t.id));
    const mine = runs.filter((r) => taskIds.has(r.task_id)).sort((a, b) => String(a.started_at).localeCompare(String(b.started_at)));
    const last = mine[mine.length - 1] || null;
    const completions = byEmp.get(row.agentId)?.training?.moduleCompletions || [];
    const reviews = completions.map((c) => ({ moduleId: c.moduleId, score: c.rubric?.score ?? null, status: c.status }));
    return {
      agentId: row.agentId, name: row.name, state: row.state, currentModule: row.moduleId, reason: row.reason,
      completedModules: row.completedModules, totalModules: row.totalModules, practicalPercent: row.practicalPercent,
      runsTotal: mine.length, runsFailed: mine.filter((r) => r.status === "failed").length,
      lastRun: last && { status: last.status, error: last.error, model: last.model || null, startedAt: last.started_at, finishedAt: last.finished_at, evidenceCount: Number(last.evidence_count) || 0 },
      reviews,
    };
  });
}

// ---- owner authorization for the automated worker + replay protection (state lives in the same queue-state row) ----
/** Owner grants (or revokes) permission for the automated worker for a bounded time. Nothing runs without this. */
export async function setAutoTraining(sql, { company, projectId, owner, enabled, hours = 2, now = Date.now() }) {
  const key = queueKey(company, projectId);
  const h = Math.min(Math.max(Number(hours) || 2, 0.25), 6);
  const auto = enabled ? { enabled: true, by: owner, at: new Date(now).toISOString(), expiresAt: new Date(now + h * 3600_000).toISOString() } : { enabled: false, by: owner, at: new Date(now).toISOString() };
  const doc = JSON.stringify({ autoTraining: auto });
  await sql`INSERT INTO wf_tasks(id,company_id,title,description,status,priority,created_by) VALUES(${key},${company},'training_queue_state',${doc},'queue_state','low',${owner})
    ON CONFLICT (id) DO UPDATE SET description=(COALESCE(NULLIF(wf_tasks.description,'')::jsonb,'{}'::jsonb) || ${doc}::jsonb)::text, updated_at=now() WHERE wf_tasks.company_id=${company} AND wf_tasks.status='queue_state'`;
  return auto;
}
export const autoTrainingActive = (state, now = Date.now()) => Boolean(state?.autoTraining?.enabled && Date.parse(state.autoTraining.expiresAt) > now);

/** Accept a worker request only if (runId, seq) is strictly newer than the last one: a captured old request cannot be replayed. */
export async function claimWorkerSeq(sql, { company, projectId, runId, seq }) {
  const key = queueKey(company, projectId);
  const doc = JSON.stringify({ worker: { runId, seq } });
  const rows = await sql`UPDATE wf_tasks SET description=(COALESCE(NULLIF(description,'')::jsonb,'{}'::jsonb) || ${doc}::jsonb)::text, updated_at=now()
    WHERE id=${key} AND company_id=${company} AND status='queue_state'
      AND ( COALESCE(NULLIF(description,'')::jsonb,'{}'::jsonb)->'worker'->>'runId' IS DISTINCT FROM ${runId}
         OR COALESCE((NULLIF(description,'')::jsonb->'worker'->>'seq')::int,0) < ${seq} )
    RETURNING id`;
  return rows.length > 0;
}

/** DB identity check: the Preview database is the one that holds the AI reviewers enabled for Preview (Production has none). */
export async function isPreviewDatabase(sql, company) {
  const rows = await sql`SELECT count(*)::int n FROM wf_agent_profiles WHERE company_id=${company} AND agent_id IN ('ai-reviewer-practical','ai-reviewer-final') AND profile_json->>'authorization_state'='ai_review_enabled_preview'`;
  return Number(rows[0]?.n) === 2;
}

/** Start of the current retry window = the owner's latest authorization or resume. */
export function retryWindowStart(state) {
  const t = [state?.autoTraining?.enabled ? state.autoTraining.at : null, state?.resumedAt].map((x) => Date.parse(x || "")).filter(Number.isFinite);
  return t.length ? Math.max(...t) : null;
}

/** Proof of life for the UI: the worker stamps every request, authorized or not (no-op until the state row exists). */
export async function touchWorkerHeartbeat(sql, { company, projectId, runId }) {
  const key = queueKey(company, projectId);
  const doc = JSON.stringify({ workerSeenAt: new Date().toISOString(), workerRunId: runId });
  await sql`UPDATE wf_tasks SET description=(COALESCE(NULLIF(description,'')::jsonb,'{}'::jsonb) || ${doc}::jsonb)::text WHERE id=${key} AND company_id=${company} AND status='queue_state'`;
}
