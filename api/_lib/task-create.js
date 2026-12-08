import { createHash, randomUUID } from "node:crypto";

export class TaskInputError extends Error {
  constructor(error, message) {
    super(message);
    this.name = "TaskInputError";
    this.error = error;
    this.userMessage = message;
  }
}

function cleanText(value, maxLength) {
  return Array.from(String(value ?? ""))
    .filter((character) => {
      const point = character.codePointAt(0);
      return point !== 0 && !(point >= 0xd800 && point <= 0xdfff);
    })
    .join("")
    .normalize("NFC")
    .slice(0, maxLength);
}

export function normalizeTaskInput(body = {}) {
  const title = cleanText(body.title, 240).trim();
  const description = cleanText(body.description, 4000);
  const priority = String(body.priority || "normal");
  const allowedPriorities = new Set(["normal", "high", "urgent"]);

  if (!title) {
    throw new TaskInputError("INVALID_TASK", "اكتب عنوان المهمة أولاً.");
  }
  if (!allowedPriorities.has(priority)) {
    throw new TaskInputError("INVALID_PRIORITY", "الأولوية المحددة غير صحيحة.");
  }

  let dueAt = null;
  if (body.dueAt !== undefined && body.dueAt !== null && body.dueAt !== "") {
    const parsed = new Date(body.dueAt);
    if (Number.isNaN(parsed.getTime())) {
      throw new TaskInputError("INVALID_DUE_DATE", "تاريخ استحقاق المهمة غير صحيح.");
    }
    dueAt = parsed;
  }

  const requestId = cleanText(body.requestId || randomUUID(), 120).trim();
  if (!requestId) {
    throw new TaskInputError("INVALID_REQUEST_ID", "تعذر إنشاء معرّف آمن للطلب. أعد المحاولة.");
  }

  return { title, description, priority, dueAt, requestId };
}

/**
 * One PostgreSQL statement writes both records. Data-modifying CTEs share
 * one statement transaction: an audit insert failure rolls the task insert back.
 * A deterministic task id makes a retried request idempotent without a schema migration.
 */
export async function createTaskAtomic(sql, { company, owner, agentId, projectId, input }) {
  const id = "task_" + createHash("sha256")
    .update(company + "\u0000" + owner + "\u0000" + input.requestId)
    .digest("hex")
    .slice(0, 48);

  const rows = await sql`
    WITH inserted_task AS (
      INSERT INTO wf_tasks
        (id, company_id, agent_id, title, description, priority, status, created_by, due_at, project_id)
      VALUES
        (${id}, ${company}, ${agentId || null}, ${input.title}, ${input.description},
         ${input.priority}, 'queued', ${owner}, ${input.dueAt}, ${projectId || null})
      ON CONFLICT (id) DO UPDATE SET id = EXCLUDED.id
      RETURNING *, (xmax = 0) AS created
    ),
    inserted_audit AS (
      INSERT INTO wf_audit_events
        (company_id, actor_id, actor_type, event_type, resource_type, resource_id, details)
      SELECT
        company_id, ${owner}, 'owner', 'task.created', 'task', id,
        jsonb_build_object('title', title, 'requestId', ${input.requestId})
      FROM inserted_task
      WHERE created
      RETURNING resource_id
    )
    SELECT inserted_task.* FROM inserted_task
  `;

  if (!rows.length) {
    throw new Error("TASK_WRITE_RETURNED_NO_ROW");
  }

  return { task: rows[0], created: rows[0].created === true };
}
