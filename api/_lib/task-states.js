// Task lifecycle vocabulary. The database stores lowercase statuses (wf_tasks.status has no CHECK constraint, so no migration is needed).
export const DB_TO_MISSION = { queued: "PENDING", assigned: "ASSIGNED", in_progress: "IN_PROGRESS", waiting_approval: "WAITING_APPROVAL", review: "WAITING_APPROVAL_REVIEW", blocked: "BLOCKED", completed: "COMPLETED", failed: "FAILED", cancelled: "CANCELLED" };
export const DB_STATUSES = ["queued", "assigned", "in_progress", "review", "waiting_approval", "blocked", "completed", "failed", "cancelled"];
const NEXT = {
  queued: ["assigned", "in_progress", "blocked", "cancelled", "waiting_approval"],
  assigned: ["in_progress", "queued", "blocked", "cancelled"],
  in_progress: ["review", "blocked", "failed", "cancelled", "waiting_approval"],
  review: ["completed", "in_progress", "failed", "blocked", "cancelled"],
  waiting_approval: ["in_progress", "cancelled", "blocked"],
  blocked: ["queued", "in_progress", "cancelled"],
  failed: ["queued", "cancelled"],
  completed: [],
  cancelled: []
};
export function missionStatus(db) { return DB_TO_MISSION[db] || "UNKNOWN"; }
/** Completed is reachable only from review (verified result) or in_progress with evidence handled by the caller. */
export function canTransition(from, to) {
  if (!DB_STATUSES.includes(to)) return { ok: false, error: "INVALID_STATUS" };
  if (from === to) return { ok: true, noop: true };
  if (!(NEXT[from] || []).includes(to)) return { ok: false, error: "INVALID_TRANSITION", from, to };
  return { ok: true };
}
