// Database side of the training queue. No new tables: lease + pause flag live in one synthetic wf_tasks row per company/project.
import { QUEUE_LIMITS, queueKey } from "./training-orchestrator.js";

const TITLE = "تدريب M%";

export async function loadQueueInput(sql, { company, projectId }) {
  const employees = await sql`SELECT a.id,a.name,a.role,a.department,a.status,a.instructions,p.profile_json->'training' AS training FROM wf_agents a LEFT JOIN wf_agent_profiles p ON p.agent_id=a.id AND p.company_id=a.company_id WHERE a.company_id=${company} AND a.project_id=${projectId} AND a.status='active'`;
  const tasks = await sql`SELECT id,agent_id,title,status,created_at FROM wf_tasks WHERE company_id=${company} AND project_id=${projectId} AND title LIKE ${TITLE} ORDER BY created_at`;
  const runs = await sql`SELECT r.id,r.task_id,r.status,r.error,r.started_at,r.finished_at FROM wf_runs r JOIN wf_tasks t ON t.id=r.task_id AND t.company_id=r.company_id WHERE r.company_id=${company} AND t.project_id=${projectId} AND t.title LIKE ${TITLE}`;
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
  const doc = JSON.stringify({ paused, pausedBy: paused ? by : null, pausedAt: paused ? new Date().toISOString() : null });
  await sql`INSERT INTO wf_tasks(id,company_id,title,description,status,priority,created_by) VALUES(${key},${company},'training_queue_state',${doc},'queue_state','low',${owner})
    ON CONFLICT (id) DO UPDATE SET description=(COALESCE(NULLIF(wf_tasks.description,'')::jsonb,'{}'::jsonb) || ${doc}::jsonb)::text, updated_at=now() WHERE wf_tasks.company_id=${company} AND wf_tasks.status='queue_state'`;
}

/** Requeue a stuck/blocked training task and close an abandoned run. Both statements are conditional and company-scoped. */
export async function requeueTask(sql, { company, projectId, taskId }) {
  await sql`UPDATE wf_runs SET status='failed',error='RUN_ABANDONED',finished_at=now() WHERE company_id=${company} AND task_id=${taskId} AND status='running' AND started_at < now() - (${Math.round(QUEUE_LIMITS.runStaleMs / 1000)} * interval '1 second')`;
  return sql`UPDATE wf_tasks SET status='queued',updated_at=now() WHERE id=${taskId} AND company_id=${company} AND project_id=${projectId} AND title LIKE ${TITLE} AND status IN ('blocked','in_progress') AND NOT EXISTS (SELECT 1 FROM wf_runs r WHERE r.task_id=${taskId} AND r.company_id=${company} AND r.status='running') RETURNING id`;
}
