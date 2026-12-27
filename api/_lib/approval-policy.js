// Human-approval policy. Pure functions. An action in SENSITIVE can only run when an approval row exists that
// (a) is 'approved', (b) was decided by a human owner (never an agent / Sara), (c) matches the exact payload, (d) is unused.
import { createHash } from "node:crypto";

export const SENSITIVE_ACTIONS = [
  "otp.send_real", "wallet.credit", "wallet.debit", "balance.adjust", "refund.issue", "price.change",
  "customer.message_send", "production.config_change", "data.delete", "permissions.change", "invoice.send", "ticket.close_real", "irreversible.any"
];
export const AGENT_ACTORS = /^(agent|sara|dalia|ai|bot|system)(:|_|-|$)/i;

export function requiresApproval(actionType) {
  const a = String(actionType || "");
  return SENSITIVE_ACTIONS.includes(a) || /^(external|financial|production|irreversible)\./.test(a);
}

export function payloadHash(payload) {
  const canon = v => v && typeof v === "object" ? (Array.isArray(v) ? v.map(canon) : Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])]))) : v;
  return createHash("sha256").update(JSON.stringify(canon(payload ?? {}))).digest("hex");
}

/** Decides whether `actionType` with `payload` may execute given the approval row (or null). */
export function canExecute({ actionType, payload, approval }) {
  if (!requiresApproval(actionType)) return { allowed: true, reason: "not_sensitive" };
  if (!approval) return { allowed: false, error: "APPROVAL_REQUIRED" };
  if (approval.action_type !== actionType) return { allowed: false, error: "APPROVAL_ACTION_MISMATCH" };
  if (approval.status !== "approved") return { allowed: false, error: "APPROVAL_NOT_APPROVED" };
  if (!approval.decided_by || AGENT_ACTORS.test(String(approval.decided_by))) return { allowed: false, error: "APPROVAL_NOT_BY_HUMAN" };
  if (approval.executed_at) return { allowed: false, error: "APPROVAL_ALREADY_USED" };
  if (approval.payload_hash && approval.payload_hash !== payloadHash(payload)) return { allowed: false, error: "APPROVAL_PAYLOAD_MISMATCH" };
  if (approval.expires_at && Date.parse(approval.expires_at) < Date.now()) return { allowed: false, error: "APPROVAL_EXPIRED" };
  return { allowed: true, reason: "approved_by_human" };
}
