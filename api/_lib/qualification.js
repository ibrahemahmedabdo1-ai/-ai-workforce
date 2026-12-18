// Employee qualification state machine + assignment gate. Pure functions (no I/O) so they are fully testable.
// States: NOT_TRAINED | TRAINING | ASSESSMENT_REQUIRED | QUALIFIED | SUSPENDED
// An employee is QUALIFIED only after an independent assessment passes and the owner explicitly approves it.
// AI review alone never grants qualification or external/financial permissions.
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
  if (t.qualificationIsSimulationOnly === true) return base("ASSESSMENT_REQUIRED", "نتيجة التقييم تجريبية؛ لا تمنح التأهيل حتى اعتماد تقييم فعلي موثق.");
  if (t.qualificationInvalidatedAt) return base("ASSESSMENT_REQUIRED", "تم إبطال الاعتماد السابق؛ يلزم تقييم ومراجعة جديدان بعد إعادة التفعيل");
  const humanReview = t.reviewer?.type === "training_reviewer" && String(t.reviewer.userId || "") === String(t.reviewedBy) && t.finalReview?.reviewerId === t.reviewedBy;
  const aiReview = t.reviewer?.type === "ai_final_assessor" && String(t.reviewer.agentId || "") === String(t.reviewedBy) && t.finalReview?.reviewerAgentId === t.reviewedBy && t.finalReview?.passed === true;
  if (!t.reviewedBy || !t.reviewedAt || (!humanReview && !aiReview)) return base("ASSESSMENT_REQUIRED", "ينقص تقييم نهائي مستقل موثق");
  if (aiReview && (!t.ownerApproval?.approvedBy || t.ownerApproval?.approvalType !== "owner_human_approval")) return base("ASSESSMENT_REQUIRED", "اجتاز التقييم الآلي وينتظر اعتماد المالك البشري");
  const planModules = Array.isArray(t.plan?.modules) ? t.plan.modules : [];
  if (planModules.length === 0) return base("TRAINING", "لا توجد وحدات تدريب عملية معتمدة في الخطة");
  const moduleIds = new Set(planModules.map(m => String(m?.id || "")).filter(Boolean));
  const usedTasks = new Set();
  const usedRuns = new Set();
  const completed = new Set();
  for (const item of Array.isArray(t.moduleCompletions) ? t.moduleCompletions : []) {
    const evidence = item?.evidence || {};
    const taskId = String(evidence.taskId || "").trim();
    const runId = String(evidence.runId || "").trim();
    if (moduleIds.has(String(item?.moduleId || "")) && item?.status === "passed" &&
        item?.reviewedBy && item?.reviewedAt &&
        ((item?.reviewer?.type === "training_reviewer" && String(item?.reviewer?.userId || "") === String(item?.reviewedBy)) ||
         (item?.reviewer?.type === "ai_training_reviewer" && String(item?.reviewer?.agentId || "") === String(item?.reviewedBy))) &&
        item?.rubric && Number(item.rubric.score) >= 80 && Array.isArray(item.rubric.criteria) && item.rubric.criteria.length === 4 &&
        taskId && runId && Number(evidence.evidenceCount) > 0 && Array.isArray(evidence.trainingCaseIds) && evidence.trainingCaseIds.length === 3 && !usedTasks.has(taskId) && !usedRuns.has(runId)) {
      completed.add(String(item.moduleId));
      usedTasks.add(taskId);
      usedRuns.add(runId);
    }
  }
  if (completed.size !== moduleIds.size) return base("TRAINING", "لم تكتمل جميع الوحدات العملية بأدلة فريدة ومراجعة مستقلة");
  return base("QUALIFIED", aiReview ? "اجتاز التقييم المستقل واعتمده المالك البشري" : "اجتاز التقييم بمراجعة مستقلة");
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
  if (t.suspension?.active) {
    t.suspension = { ...t.suspension, active: false, liftedBy: by, liftedAt: at };
    t.qualificationInvalidatedAt = at;
    delete t.reviewedBy;
    delete t.reviewedAt;
  }
  return t;
}

/** Keeps every attempt (for retrain/retest history); latest evaluation stays in `evaluation`. */
export function recordAttempt(training, attempt) {
  const attempts = [...(Array.isArray(training?.attempts) ? training.attempts : []), attempt].slice(-20);
  return { ...(training || {}), attempts };
}
