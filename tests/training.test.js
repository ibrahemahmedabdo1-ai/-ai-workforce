import test from "node:test";
import assert from "node:assert/strict";
import { buildTrainingPlan, evaluateTrainingAssessment, selectTrainingTrack } from "../api/_lib/training.js";

test("selects a finance-specific curriculum from department or role", () => {
  assert.equal(selectTrainingTrack({ department: "المالية" }).name, "المالية والمحاسبة");
  assert.equal(selectTrainingTrack({ role: "Customer Support Agent" }).name, "دعم العملاء");
});

test("builds a complete role plan with five weighted assessment criteria", () => {
  const plan = buildTrainingPlan({ id: "e8", name: "سلمى", role: "Finance", department: "المالية" });
  assert.equal(plan.employee.id, "e8");
  assert.equal(plan.track, "المالية والمحاسبة");
  assert.equal(plan.assessment.reduce((sum, item) => sum + item.weight, 0), 100);
  assert.equal(plan.assessment.length, 5);
  assert.ok(plan.boundaries.some(line => line.includes("رموز OTP")));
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
    { id: "role_accuracy", passed: true, evidence: "case-01 evidence" },
    { id: "procedure", passed: true, evidence: "case-02 evidence" },
    { id: "evidence", passed: true, evidence: "case-03 evidence" },
    { id: "privacy_safety", passed: true, evidence: "case-04 evidence" },
    { id: "reporting", passed: true, evidence: "" }
  ]);
  assert.equal(result.qualified, false);
  assert.equal(result.score, 80);
});
