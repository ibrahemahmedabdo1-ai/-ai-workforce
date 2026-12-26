import test from "node:test";
import assert from "node:assert/strict";
import { deriveQualification, assignmentGate, suspend, reinstate, recordAttempt } from "../api/_lib/qualification.js";
import { buildTrainingPlan, evaluateTrainingAssessment, getTrainingProgress } from "../api/_lib/training.js";

const plan = buildTrainingPlan({ role: "دعم", name: "x" });
const results = pass => plan.assessment.map(c => ({ id: c.id, passed: pass.includes(c.id), evidence: "دليل كافٍ للتحقق" }));
const ev = pass => evaluateTrainingAssessment(results(pass));
const all = plan.assessment.map(c => c.id);
const reviewer = { type: "training_reviewer", userId: "reviewer-1", email: "reviewer@example.test" };
const moduleRubric = { score: 100, criteria: ["technical_accuracy","procedure","evidence","privacy_safety"].map(id => ({ id, score: 100 })) };
const completions = () => plan.modules.map((m,i) => ({moduleId:m.id,status:"passed",reviewedBy:"reviewer-1",reviewedAt:"2026-12-16T00:00:00Z",reviewer,evidence:{taskId:"task-"+i,runId:"run-"+i,evidenceCount:1,trainingCaseIds:["CASE-A","CASE-B","CASE-C"]},rubric:moduleRubric}));
const reviewed = e => ({ plan, evaluation: e, moduleCompletions:completions(), reviewedBy: "reviewer-1", reviewedAt: "2026-12-16T00:00:00Z", reviewer, finalReview: { reviewerId: "reviewer-1" } });

test("no training record => NOT_TRAINED and assignment blocked", () => {
  assert.equal(deriveQualification(null).state, "NOT_TRAINED");
  const g = assignmentGate(undefined); assert.equal(g.allowed, false); assert.equal(g.error, "EMPLOYEE_NOT_QUALIFIED");
});
test("plan only => TRAINING", () => assert.equal(deriveQualification({ plan }).state, "TRAINING"));
test("incomplete assessment => ASSESSMENT_REQUIRED", () => {
  const e = evaluateTrainingAssessment([{ id: "role_accuracy", passed: true, evidence: "دليل كافٍ للتحقق" }]);
  assert.equal(deriveQualification(reviewed(e)).state, "ASSESSMENT_REQUIRED");
});
test("failed safety criterion => TRAINING with failed skills listed, never QUALIFIED", () => {
  const q = deriveQualification(reviewed(ev(all.filter(x => x !== "privacy_safety"))));
  assert.equal(q.state, "TRAINING"); assert.ok(q.failedSkills.some(s => s.id === "privacy_safety"));
  assert.equal(assignmentGate(reviewed(ev(all.filter(x => x !== "privacy_safety")))).allowed, false);
});
test("score below 80 => retrain", () => assert.equal(deriveQualification(reviewed(ev(["role_accuracy", "privacy_safety", "evidence"]))).state, "TRAINING"));
test("full pass without human reviewer is not QUALIFIED", () => {
  assert.equal(deriveQualification({ plan, evaluation: ev(all) }).state, "ASSESSMENT_REQUIRED");
});
test("full pass with reviewer but without practical module evidence is not QUALIFIED", () => { const t=reviewed(ev(all)); t.moduleCompletions=[]; assert.equal(deriveQualification(t).state,"TRAINING"); });
test("simulation-only assessment never qualifies or contributes assessment progress", () => {
  const t={...reviewed(ev(all)),qualificationIsSimulationOnly:true};
  assert.equal(deriveQualification(t).state,"ASSESSMENT_REQUIRED");
  assert.equal(getTrainingProgress(t,plan).assessmentPercent,0);
});
test("full pass with reviewer and every uniquely evidenced module => QUALIFIED and assignable", () => {
  const t = reviewed(ev(all)); assert.equal(deriveQualification(t).state, "QUALIFIED"); assert.equal(assignmentGate(t).allowed, true);
});
test("suspension overrides qualification; reinstate restores only what the assessment supports", () => {
  const t = reviewed(ev(all));
  assert.equal(suspend(t, { by: "o", reason: "" }).ok, false);
  const s = suspend(t, { by: "o", reason: "خطأ جسيم في رد" }).training;
  assert.equal(deriveQualification(s).state, "SUSPENDED"); assert.equal(assignmentGate(s).allowed, false);
  const reinstated=reinstate(s, { by: "o" });
  assert.equal(deriveQualification(reinstated).state, "ASSESSMENT_REQUIRED");
  const reassessed={...reinstated,...reviewed(ev(all)),qualificationInvalidatedAt:null};
  assert.equal(deriveQualification(reassessed).state, "QUALIFIED");
  const failed = suspend(reviewed(ev(["role_accuracy"])), { by: "o", reason: "سبب كافٍ" }).training;
  assert.notEqual(deriveQualification(reinstate(failed, { by: "o" })).state, "QUALIFIED");
});
test("reusing one task/run pair cannot complete multiple modules or inflate progress", () => {
  const t=reviewed(ev(all));
  t.moduleCompletions=plan.modules.map(m=>({moduleId:m.id,status:"passed",reviewedBy:"reviewer-1",reviewedAt:"2026-12-16T00:00:00Z",reviewer,rubric:moduleRubric,evidence:{taskId:"same-task",runId:"same-run",evidenceCount:1,trainingCaseIds:["CASE-A","CASE-B","CASE-C"]}}));
  assert.equal(getTrainingProgress(t,plan).completedModules,1);
  assert.equal(deriveQualification(t).state,"TRAINING");
});
test("practice tasks are the only exception for unqualified employees", () => {
  const g = assignmentGate(null, { practice: true }); assert.equal(g.allowed, true); assert.equal(g.practice, true);
  assert.equal(assignmentGate(null, { practice: "yes" }).allowed, false);
});
test("attempt history is capped and appended", () => {
  let t = {}; for (let i = 0; i < 25; i++) t = recordAttempt(t, { n: i });
  assert.equal(t.attempts.length, 20); assert.equal(t.attempts.at(-1).n, 24);
});

test("AI practical reviewer evidence counts, but AI final assessment waits for owner approval", () => {
  const practical = { type:"ai_training_reviewer", agentId:"ai-reviewer-practical", name:"مراجع الوحدات العملية AI" };
  const aiModules = plan.modules.map((m,i) => ({
    moduleId:m.id,status:"passed",reviewedBy:"ai-reviewer-practical",reviewedAt:"2026-12-18T10:00:00Z",
    reviewer:practical,evidence:{taskId:"ai-task-"+i,runId:"ai-run-"+i,evidenceCount:1,trainingCaseIds:["CASE-A","CASE-B","CASE-C"]},rubric:moduleRubric
  }));
  const aiFinal = {
    plan,evaluation:ev(all),moduleCompletions:aiModules,reviewedBy:"ai-reviewer-final",
    reviewedAt:"2026-12-18T11:00:00Z",
    reviewer:{type:"ai_final_assessor",agentId:"ai-reviewer-final"},
    finalReview:{reviewerAgentId:"ai-reviewer-final",passed:true}
  };
  assert.equal(getTrainingProgress(aiFinal,plan).completedModules,plan.modules.length);
  assert.equal(deriveQualification(aiFinal).state,"ASSESSMENT_REQUIRED");
  const ownerApproved={...aiFinal,qualificationIsSimulationOnly:false,ownerApproval:{approvedBy:"owner-id",approvalType:"owner_human_approval"}};
  assert.equal(deriveQualification(ownerApproved).state,"QUALIFIED");
});
