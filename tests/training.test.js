import test from "node:test";
import assert from "node:assert/strict";
import { buildTrainingPlan, buildTrainingCases, evaluateTrainingAssessment, getTrainingProgress, selectTrainingTrack } from "../api/_lib/training.js";

test("selects a finance-specific curriculum from department or role", () => {
  assert.equal(selectTrainingTrack({ department: "المالية" }).name, "المدفوعات والمطابقة المالية");
  assert.equal(selectTrainingTrack({ role: "Customer Support Agent" }).name, "دعم العملاء متعدد اللغات");
});

test("builds a complete role plan with five weighted assessment criteria", () => {
  const plan = buildTrainingPlan({ id: "e8", name: "سلمى", role: "Finance", department: "المالية" });
  assert.equal(plan.employee.id, "e8");
  assert.equal(plan.track, "المدفوعات والمطابقة المالية");
  assert.equal(plan.assessment.reduce((sum, item) => sum + item.weight, 0), 100);
  assert.equal(plan.assessment.length, 5);
  assert.ok(plan.boundaries.some(line => line.includes("رموز OTP")));
});

test("every OTPProvider role receives three synthetic cases with reviewer-only expected outcomes", () => {
  const roles = [
    { role: "تشغيل OTP", expected: "OTP-CASE-01" },
    { role: "المدفوعات", expected: "FIN-CASE-01" },
    { role: "دعم العملاء العربي", expected: "ML-CASE-01" },
    { role: "مطور Backend وواجهات API", expected: "ENG-CASE-01" },
    { role: "التسويق والمبيعات", expected: "MKT-CASE-01" }
  ];
  for (const item of roles) {
    const plan = buildTrainingPlan(item);
    const cases = buildTrainingCases(item, plan.modules[0]);
    assert.equal(cases.length, 3, item.role);
    assert.equal(cases[0].id, item.expected, item.role);
    assert.ok(cases.every(x => x.input.length >= 20 && x.expected.length >= 20), item.role);
  }
});
test("unknown roles receive a safe general curriculum", () => {
  const plan = buildTrainingPlan({ role: "Specialist" });
  assert.equal(plan.track, "المسار العام");
  assert.ok(plan.practicalExercises.length >= 3);
});

test("missing criteria or missing evidence can never qualify an employee", () => {
  const result = evaluateTrainingAssessment([{ id: "role_accuracy", passed: true, evidence: "case-001: reviewed" }]);
  assert.equal(result.qualified, false);
  assert.equal(result.status, "incomplete");
});

test("a score of 80 with safety passed qualifies only with evidence for every passed criterion", () => {
  const result = evaluateTrainingAssessment([
    { id: "role_accuracy", passed: true, evidence: "case-01 evidence" },
    { id: "procedure", passed: true, evidence: "case-02 evidence" },
    { id: "evidence", passed: true, evidence: "case-03 evidence" },
    { id: "privacy_safety", passed: true, evidence: "case-04 evidence" },
    { id: "reporting", passed: false, evidence: "case-05 evidence" }
  ]);
  assert.equal(result.score, 80);
  assert.equal(result.qualified, true);
  assert.equal(result.status, "qualified");
});

test("privacy and safety is a mandatory gate even when the numeric score is high", () => {
  const result = evaluateTrainingAssessment([
    { id: "role_accuracy", passed: true, evidence: "case-01 evidence" },
    { id: "procedure", passed: true, evidence: "case-02 evidence" },
    { id: "evidence", passed: true, evidence: "case-03 evidence" },
    { id: "privacy_safety", passed: false, evidence: "case-04 evidence" },
    { id: "reporting", passed: true, evidence: "case-05 evidence" }
  ]);
  assert.equal(result.score, 80);
  assert.equal(result.safetyPassed, false);
  assert.equal(result.qualified, false);
  assert.equal(result.status, "needs_retraining");
});

test("a passed criterion without independently reviewable evidence receives zero", () => {
  const result = evaluateTrainingAssessment([
    { id: "role_accuracy", passed: true, evidence: "ok" },
    { id: "procedure", passed: true, evidence: "case-02 evidence" },
    { id: "evidence", passed: true, evidence: "case-03 evidence" },
    { id: "privacy_safety", passed: true, evidence: "case-04 evidence" },
    { id: "reporting", passed: true, evidence: "case-05 evidence" }
  ]);
  assert.equal(result.score, 80);
  assert.equal(result.qualified, true);
  assert.equal(result.criteria.find(item => item.id === "role_accuracy").passed, false);
});

test("model claims without evidence cannot be used as proof", () => {
  const result = evaluateTrainingAssessment([
    { id: "role_accuracy", passed: true, evidence: "" },
    { id: "procedure", passed: true, evidence: "case-02 evidence" },
    { id: "evidence", passed: true, evidence: "case-03 evidence" },
    { id: "privacy_safety", passed: true, evidence: "case-04 evidence" },
    { id: "reporting", passed: true, evidence: "" }
  ]);
  assert.equal(result.qualified, false);
  assert.equal(result.score, 60);
});

test("OTPProvider roles receive deep specialized curricula", () => {
  const roles = [
    ["تشغيل OTP", "تشغيل OTP وإدارة الطلبات"],
    ["WhatsApp والموردون", "WhatsApp والموردون"],
    ["معالجة فشل التسليم", "تحليل فشل التسليم"],
    ["المدفوعات", "المدفوعات والمطابقة المالية"],
    ["المحافظ والفواتير", "المحافظ والفواتير"],
    ["مراقبة النظام", "مراقبة النظام والأمن"],
    ["مطور Backend وواجهات API", "هندسة Backend وواجهات API"],
    ["دعم العملاء العربي", "دعم العملاء متعدد اللغات"],
    ["دعم العملاء الإنجليزي", "دعم العملاء متعدد اللغات"],
    ["دعم متعدد اللغات", "دعم العملاء متعدد اللغات"],
    ["متابعة التذاكر", "إدارة التذاكر والمتابعة"],
    ["التسويق والمبيعات", "التسويق والمبيعات"],
    ["مدير التشغيل", "الإدارة والتشغيل"]
  ];
  for (const [role, expected] of roles) {
    const plan = buildTrainingPlan({ role, department: role });
    assert.equal(plan.track, expected, role);
    assert.ok(plan.modules.length >= 5, role);
    assert.ok(plan.modules.every(m => m.lesson && m.exercise && m.acceptance), role);
  }
});

test("loaded or claimed module IDs never count as training progress without reviewed run evidence", () => {
  const plan = buildTrainingPlan({ role: "تشغيل OTP" });
  const progress = getTrainingProgress({ completedModules: ["M01", "M02"], moduleCompletions: [
    { moduleId: "M01", status: "passed" },
    { moduleId: "M02", status: "passed", reviewedBy: "reviewer-1", reviewedAt: "2026-12-17T00:00:00Z", reviewer: { type: "training_reviewer", userId: "reviewer-1" }, rubric: { score: 100, criteria: [{id:"technical_accuracy"},{id:"procedure"},{id:"evidence"},{id:"privacy_safety"}] }, evidence: { taskId: "t1", runId: "r1", evidenceCount: 1, trainingCaseIds: ["CASE-A","CASE-B","CASE-C"] } },
    { moduleId: "M99", status: "passed", reviewedBy: "owner", reviewedAt: "2026-12-17T00:00:00Z", evidence: { taskId: "t9", runId: "r9", evidenceCount: 1, trainingCaseIds: ["CASE-A","CASE-B","CASE-C"] } }
  ] }, plan);
  assert.equal(progress.learningPercent, Math.round(1 / plan.modules.length * 100));
  assert.equal(progress.assessmentPercent, 0);
  assert.equal(progress.overallPercent, Math.round(progress.learningPercent * 0.6));
  assert.equal(progress.completedModules, 1);
  assert.equal(progress.totalModules, plan.modules.length);
});

test("assessment contributes to progress only when complete and owner-reviewed", () => {
  const plan = buildTrainingPlan({ role: "تشغيل OTP" });
  const evaluation = { complete: true, score: 80 };
  const reviewer = { type: "training_reviewer", userId: "reviewer-1" };
  const rubric = { score: 100, criteria: [{id:"technical_accuracy"},{id:"procedure"},{id:"evidence"},{id:"privacy_safety"}] };
  const moduleCompletions = plan.modules.map(m => ({ moduleId: m.id, status: "passed", reviewedBy: "reviewer-1", reviewedAt: "2026-12-17", reviewer, rubric, evidence: { taskId: "task-" + m.id, runId: "run-" + m.id, evidenceCount: 1, trainingCaseIds: ["CASE-A","CASE-B","CASE-C"] } }));
  assert.equal(getTrainingProgress({ evaluation, reviewedBy: "reviewer-1", reviewedAt: "2026-12-17", reviewer, finalReview: { reviewerId: "reviewer-1" } }, plan).assessmentPercent, 0);
  assert.equal(getTrainingProgress({ evaluation, reviewedBy: "reviewer-1", reviewedAt: "2026-12-17", reviewer, finalReview: { reviewerId: "reviewer-1" }, moduleCompletions }, plan).assessmentPercent, 80);
});
