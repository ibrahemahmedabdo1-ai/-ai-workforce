// Employee qualification state machine + assignment gate. Pure functions (no I/O) so they are fully testable.
// States: NOT_TRAINED | TRAINING | ASSESSMENT_REQUIRED | QUALIFIED | SUSPENDED
// An employee is QUALIFIED only when a human reviewer saved a complete assessment that passed (score >= 80, safety passed)
// and nobody suspended them afterwards. Nothing here grants external/financial permissions.
export const QUALIFICATION_STATES = ["NOT_TRAINED", "TRAINING", "ASSESSMENT_REQUIRED", "QUALIFIED", "SUSPENDED"];

export function deriveQualification(training) {
  const t = training && typeof training === "object" ? training : null;
  const failedSkills = [];
  const base = (state, reason) => ({ state, reason, failedSkills, attempts: Array.isArray(t?.attempts) ? t.attempts.length : (t?.evaluation ? 1 : 0), score: t?.evaluation?.score ?? null });
  if (t?.suspension?.active === true) return base("SUSPENDED", t.suspension.reason || "تم إيقاف التأهيل من المشرف");
  if (!t || (!t.plan && !t.evaluation)) return base("NOT_TRAINED", "لا توجد خطة تدريب محفوظة");
  const ev = t.evaluation;
  if (!ev) return base("TRAINING", "الخطة موجودة ولم يبدأ التقييم");
  for (const c of ev.criteria || []) if (!c.passed) failedSkills.push({ id: c.id, label: c.label });
  if (ev.complete !== true) return base("ASSESSMENT_REQUIRED", "التقييم غير مكتمل");
  if (!(ev.qualified === true && ev.score >= 80 && ev.safetyPassed === true)) return base("TRAINING", "لم يجتز التقييم؛ مطلوب إعادة تدريب في المهارات الفاشلة");
  if (!t.reviewedBy || !t.reviewedAt) return base("ASSESSMENT_REQUIRED", "ينقص اعتماد مراجع بشري");
  return base("QUALIFIED", "اجتاز التقييم بمراجعة بشرية");
}

/** Task can be assigned to the employee only when QUALIFIED. Practice/assessment tasks are the explicit exception. */
export function assignmentGate(training, { practice = false } = {}) {
  const q = deriveQualification(training);
  if (practice === true) return { allowed: true, practice: true, qualification: q };
  if (q.state === "QUALIFIED") return { allowed: true, qualification: q };
  return { allowed: false, error: "EMPLOYEE_NOT_QUALIFIED", qualification: q,
    message: "لا يمكن إسناد مهمة تشغيلية لموظف غير مؤهل (" + q.state + "). أكمل التدريب والتقييم أولًا أو أنشئ المهمة كتمرين تدريبي." };
}

export function suspend(training, { by, reason, at = new Date().toISOString() }) {
  const r = String(reason || "").trim();
  if (r.length < 4) return { ok: false, error: "REASON_REQUIRED" };
  return { ok: true, training: { ...(training || {}), suspension: { active: true, reason: r.slice(0, 500), by, at } } };
}

/** Reinstating never re-qualifies: the employee returns to whatever the saved assessment supports. */
export function reinstate(training, { by, at = new Date().toISOString() }) {
  const t = { ...(training || {}) };
  if (t.suspension?.active) t.suspension = { ...t.suspension, active: false, liftedBy: by, liftedAt: at };
  return t;
}

/** Keeps every attempt (for retrain/retest history); latest evaluation stays in `evaluation`. */
export function recordAttempt(training, attempt) {
  const attempts = [...(Array.isArray(training?.attempts) ? training.attempts : []), attempt].slice(-20);
  return { ...(training || {}), attempts };
}
