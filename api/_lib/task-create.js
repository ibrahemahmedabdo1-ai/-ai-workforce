// Atomic, idempotent task creation for AI Workforce.
//
// Why this exists: task.create used to run `INSERT wf_tasks` and then a separate `INSERT wf_audit_events`
// as two independent HTTP calls. If the second failed (e.g. jsonb rejecting a lone surrogate produced by
// `slice(0,240)` cutting an emoji, SQLSTATE 22P02) the task stayed saved while the user saw an error, and a
// retry created a duplicate. Now both rows are written by ONE statement (all-or-nothing) and the task id is
// derived from a client request id so a retry can never create a second task.
import { createHash, randomUUID } from "node:crypto";

export const PRIORITIES = ["low", "normal", "high", "urgent"];
const REQUEST_ID = /^[A-Za-z0-9_-]{8,100}$/;

export class InputError extends Error {
  constructor(error, message) { super(error); this.error = error; this.userMessage = message; }
}

/** Remove NUL (Postgres cannot store it) and repair lone surrogates (jsonb rejects them). */
export function cleanText(value, max) {
  let s = String(value ?? "");
  if (s.includes("\u0000")) throw new InputError("INVALID_CHARACTERS", "النص يحتوي على رموز غير مدعومة. أزل الرموز الغريبة وأعد المحاولة.");
  s = typeof s.toWellFormed === "function" ? s.toWellFormed() : s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "�");
  if (max && s.length > max) { s = s.slice(0, max); s = typeof s.toWellFormed === "function" ? s.toWellFormed() : s; }
  return s;
}

/** Deterministic UUID-shaped id: same (company, owner, requestId) => same task id. */
export function taskIdFor(company, owner, requestId) {
  if (!requestId) return randomUUID();
  const h = createHash("sha256").update(["task", company, owner, requestId].join("\u0001")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function normalizeTaskInput(b) {
  const title = cleanText(b.title, 0).trim();
  if (!title || title.length > 240) throw new InputError("INVALID_TASK", "عنوان المهمة مطلوب ولا يزيد عن 240 حرفًا.");
  const description = cleanText(b.description, 4000);
  const priority = String(b.priority || "normal");
  if (!PRIORITIES.includes(priority)) throw new InputError("INVALID_PRIORITY", "أولوية المهمة غير صالحة.");
  let dueAt = null;
  if (b.dueAt) { const t = Date.parse(b.dueAt); if (!Number.isFinite(t)) throw new InputError("INVALID_DUE_DATE", "تاريخ الاستحقاق غير صالح."); dueAt = new Date(t).toISOString(); }
  const requestId = b.requestId == null || b.requestId === "" ? null : String(b.requestId);
  if (requestId && !REQUEST_ID.test(requestId)) throw new InputError("INVALID_REQUEST_ID", "معرّف الطلب غير صالح.");
  return { title, description, priority, dueAt, requestId };
}

/**
 * Writes the task and its audit event in ONE statement. Returns { task, created }.
 * Throws if the audit row was not written, so the caller can never report success without both rows.
 * `sql` is a neon-style tagged template function.
 */
export async function createTaskAtomic(sql, { company, owner, agentId, projectId, input, practice = false }) {
  const id = taskIdFor(company, owner, input.requestId);
  const details = JSON.stringify({ title: input.title, requestId: input.requestId || null, practice: practice === true });
  const rows = await sql`
    WITH ins AS (
      INSERT INTO wf_tasks(id,company_id,agent_id,title,description,priority,status,created_by,due_at,project_id)
      VALUES(${id},${company},${agentId || null},${input.title},${input.description},${input.priority},'queued',${owner},${input.dueAt},${projectId || null})
      ON CONFLICT (id) DO NOTHING
      RETURNING *
    ), aud AS (
      INSERT INTO wf_audit_events(company_id,actor_id,actor_type,event_type,resource_type,resource_id,details)
      SELECT company_id,created_by,'owner','task.created','task',id,${details}::jsonb FROM ins
      RETURNING id
    )
    SELECT ins.*, (SELECT count(*)::int FROM aud) AS audit_rows FROM ins`;
  if (rows.length === 1) {
    if (Number(rows[0].audit_rows) !== 1) throw Object.assign(new Error("AUDIT_NOT_WRITTEN"), { code: "AUDIT_NOT_WRITTEN" });
    const { audit_rows, ...task } = rows[0];
    return { task, created: true };
  }
  // Conflict => this request id was already saved. Return the stored task (same company and owner only).
  const existing = await sql`SELECT * FROM wf_tasks WHERE id=${id} AND company_id=${company} AND created_by=${owner} LIMIT 1`;
  if (!existing.length) throw Object.assign(new Error("TASK_NOT_FOUND_AFTER_CONFLICT"), { code: "TASK_NOT_FOUND_AFTER_CONFLICT" });
  return { task: existing[0], created: false };
}

/** Classify a database/network error WITHOUT exposing its message (it can contain row values). */
export function classifyDbError(e) {
  const code = String((e && (e.code || e.sourceError?.code)) || "");
  const constraint = e && e.constraint ? String(e.constraint) : undefined;
  const base = { pgCode: code || undefined, constraint, table: e && e.table ? String(e.table) : undefined, column: e && e.column ? String(e.column) : undefined, name: e && e.name ? String(e.name) : undefined };
  if (code === "AUDIT_NOT_WRITTEN") return { ...base, status: 500, kind: "audit_failed", retryable: true, userMessage: "تعذر حفظ سجل التدقيق، لذلك لم تُحفظ المهمة. أعد المحاولة." };
  if (code === "23503") return { ...base, status: 409, kind: "reference_missing", retryable: false, userMessage: "الموظف أو الشركة المرتبطة بالمهمة غير موجودة. حدّث الصفحة واختر موظفًا صالحًا." };
  if (code === "23505") return { ...base, status: 409, kind: "duplicate", retryable: false, userMessage: "هذا الطلب محفوظ مسبقًا." };
  if (["22021", "22P02", "22P05", "22001", "22007", "22008"].includes(code)) return { ...base, status: 400, kind: "invalid_data", retryable: false, userMessage: "تعذر حفظ المهمة بسبب نص أو تاريخ غير صالح. عدّل المدخلات وأعد المحاولة." };
  if (/^(08|53|57P0)/.test(code) || /fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|UND_ERR|timeout/i.test(String(e && (e.message || e.name)))) return { ...base, status: 503, kind: "db_unavailable", retryable: true, userMessage: "تعذر الاتصال بقاعدة البيانات مؤقتًا. أعد المحاولة بعد لحظات؛ لن تتكرر المهمة." };
  return { ...base, status: 500, kind: "storage_error", retryable: true, userMessage: "تعذر حفظ بيانات المهمة أو سجل التدقيق." };
}

/** One safe log line: operation, request id, PG code, constraint. Never message, params, PIN, keys or customer data. */
export function logStorageError(op, requestId, info) {
  console.error("workforce.error " + JSON.stringify({ op, requestId: requestId || null, kind: info.kind, pgCode: info.pgCode, constraint: info.constraint, table: info.table, column: info.column, name: info.name }));
}
