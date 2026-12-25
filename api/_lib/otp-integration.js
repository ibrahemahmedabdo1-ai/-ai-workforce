// Secure integration layer: AI Workforce -> OTPProvider.
// Design rules (from the mission): separate layer, per-employee permissions, company separation, per-operation audit,
// no duplicate execution, no secrets in code (env only), NEVER invent endpoints, never open production DB access.
//
// STATE OF THE OTHER SIDE (verified in the OTPProvider repo): there is NO HTTP aggregate-read API for the workforce yet.
// The only approved read path is the SELECT-only schema `workforce_bridge_read` (migration 0024, PR #118, NOT applied to production).
// Therefore this client defines operations and enforces policy, and talks through an injected transport. With no transport
// configured every call returns NOT_CONFIGURED; nothing is ever sent.
import { createHmac, randomUUID } from "node:crypto";
import { canExecute, requiresApproval, payloadHash } from "./approval-policy.js";
import { deriveQualification } from "./qualification.js";

// Operations that exist as approved, read-only aggregates. Anything else is rejected, not guessed.
export const OPERATIONS = {
  "otp_delivery_daily.read": { readOnly: true, source: "workforce_bridge_read.otp_delivery_daily", permission: "otp.aggregate.read" },
  "provider_health_latest.read": { readOnly: true, source: "workforce_bridge_read.provider_health_latest", permission: "otp.aggregate.read" },
  "ticket_status_summary.read": { readOnly: true, source: "workforce_bridge_read.ticket_status_summary", permission: "otp.aggregate.read" }
};
// Permissions the owner may grant: ONLY those of read-only operations. Sensitive actions (customer messages, money, config) are never grantable here.
export const GRANTABLE_PERMISSIONS = Object.freeze(Object.fromEntries([...new Set(Object.values(OPERATIONS).filter(o => o.readOnly).map(o => o.permission))].map(k => [k, "قراءة إحصائيات OTPProvider المجمّعة (التسليم، صحة المزودين، ملخص التذاكر) — قراءة فقط"])));
/** Effective grants of an employee profile: they count only while the employee is QUALIFIED (suspension/invalidations drop them). */
export function grantedPermissions(profileJson) {
  const q = deriveQualification(profileJson?.training);
  if (q.state !== "QUALIFIED") return [];
  const list = Array.isArray(profileJson?.grants?.permissions) ? profileJson.grants.permissions : [];
  return list.map(x => String(x?.permission || "")).filter(k => Object.hasOwn(GRANTABLE_PERMISSIONS, k));
}
// Known-missing capabilities (documented, not faked).
export const MISSING = [
  "HTTP endpoint for aggregate reads (only DB views exist; migration 0024 not applied to production)",
  "Per-request OTP status lookup for the workforce (current /v1/otp/{id} needs a project API key, which must not be handed to employees)",
  "Ticket reply/close endpoints for service identities (support routes require a staff session)",
  "Service-to-service identity (WORKFORCE_BRIDGE_SECRET must be set in both secret managers by the owner)"
];

export function signRequest(secret, { timestamp, nonce, operation, body }) {
  return createHmac("sha256", secret).update([timestamp, nonce, operation, payloadHash(body)].join(".")).digest("hex");
}

export function createOtpIntegration({ env = process.env, transport = null, audit = async () => {}, now = () => Date.now() } = {}) {
  const seen = new Map(); // idempotency key -> result (per process; the durable guard is the audit row)
  async function call({ employee, company, operation, params = {}, idempotencyKey, approval = null }) {
    const op = OPERATIONS[operation];
    const log = (outcome, extra = {}) => audit({ at: new Date(now()).toISOString(), employeeId: employee?.id || null, company, operation, outcome, ...extra });
    if (!op) { await log("rejected", { error: "UNKNOWN_OPERATION" }); return { ok: false, error: "UNKNOWN_OPERATION", message: "العملية غير معرّفة؛ لا يتم اختراع نقاط اتصال." }; }
    if (requiresApproval(operation) || !op.readOnly) {
      const g = canExecute({ actionType: operation, payload: params, approval });
      if (!g.allowed) { await log("blocked", { error: g.error }); return { ok: false, error: g.error }; }
    }
    if (!employee?.id || employee.qualification !== "QUALIFIED") { await log("blocked", { error: "EMPLOYEE_NOT_QUALIFIED" }); return { ok: false, error: "EMPLOYEE_NOT_QUALIFIED" }; }
    if (!Array.isArray(employee.permissions) || !employee.permissions.includes(op.permission)) { await log("blocked", { error: "PERMISSION_DENIED" }); return { ok: false, error: "PERMISSION_DENIED" }; }
    if (!company || employee.company !== company) { await log("blocked", { error: "COMPANY_MISMATCH" }); return { ok: false, error: "COMPANY_MISMATCH" }; }
    const secret = env.WORKFORCE_BRIDGE_SECRET;
    if (!secret || !transport) { await log("not_configured"); return { ok: false, error: "NOT_CONFIGURED", message: "الربط غير مفعّل: لم يُضبط WORKFORCE_BRIDGE_SECRET أو قناة النقل." }; }
    const key = String(idempotencyKey || "");
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(key)) return { ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" };
    const dedupe = [company, employee.id, operation, key].join("|");
    if (seen.has(dedupe)) { await log("duplicate"); return { ...seen.get(dedupe), duplicate: true }; }
    const timestamp = String(Math.floor(now() / 1000)), nonce = randomUUID();
    const signature = signRequest(secret, { timestamp, nonce, operation, body: params });
    let out;
    try {
      const r = await transport({ operation, source: op.source, params, headers: { "x-wf-timestamp": timestamp, "x-wf-nonce": nonce, "x-wf-signature": signature, "x-wf-company": company } });
      out = { ok: true, data: r, evidence: { source: op.source, fetchedAt: new Date(now()).toISOString() } };
      await log("ok");
    } catch (e) {
      out = { ok: false, error: "UPSTREAM_UNAVAILABLE", message: "تعذر الاتصال بـ OTPProvider." }; // never echo upstream message (may hold data)
      await log("upstream_error", { name: e && e.name });
    }
    if (out.ok) seen.set(dedupe, out);
    return out;
  }
  return { call, operations: Object.keys(OPERATIONS), missing: MISSING };
}
