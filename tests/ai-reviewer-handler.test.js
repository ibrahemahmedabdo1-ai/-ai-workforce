// AI practical/final reviewer + owner approval, exercised through the real handler with a faked DB and a faked Gemini transport.
import "./helpers/ensure-module-mocks.js";
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { buildTrainingPlan, getTrainingProgress } from "../api/_lib/training.js";
import { deriveQualification } from "../api/_lib/qualification.js";

const OWNER = "d7fa7297-78f1-4504-8e10-bbd1b0d7aafe", ACCESS = "owner-code-test";
const PRACTICAL = "ai-reviewer-practical", FINAL = "ai-reviewer-final";
const employee = { id: "e1", name: "ليلى", role: "دعم العملاء العربي", department: "الدعم", status: "active" };
const plan = buildTrainingPlan(employee), M = plan.modules;
let calls = [], profile = {}, proofRows = [], updateRows = null, reviewerEnabled = true, gem = [];
const fakeSql = async (strings, ...values) => {
  const q = strings.join("?"); calls.push({ q, values });
  if (/FROM wf_users WHERE role='owner'/.test(q)) return [{ id: OWNER }];
  if (/FROM wf_companies c JOIN wf_memberships m/.test(q)) return [{ id: "code-empire" }];
  if (/WHERE a\.id=\? AND a\.company_id=\? LIMIT 1/.test(q) && /a\.status,p\.profile_json/.test(q) && /ai-reviewer|JOIN wf_agent_profiles/.test(q) && values[0] !== "e1")
    return reviewerEnabled ? [{ id: values[0], name: values[0] === FINAL ? "المراجع النهائي AI" : "مراجع التدريب العملي AI", role: "AI reviewer", status: "active", profile_json: { authorization_state: "ai_review_enabled_preview" } }] : [{ id: values[0], profile_json: {} }];
  if (/SELECT a\.id,a\.name,a\.role,a\.department,a\.status,p\.profile_json/.test(q)) return [{ ...employee, profile_json: { training: profile } }];
  if (/SELECT a\.id,a\.name,a\.role,a\.department,p\.profile_json FROM wf_agents a/.test(q)) return [{ ...employee, profile_json: { training: profile } }];
  if (/FROM wf_tasks t JOIN wf_runs r/.test(q)) return proofRows;
  if (/UPDATE wf_agent_profiles/.test(q)) { if (updateRows) return updateRows; const m = /moduleCompletions/.test(q); return [{ profile_json: { training: { ...profile, ...(m ? { moduleCompletions: [...(profile.moduleCompletions || []), JSON.parse(values.find((v) => typeof v === "string" && v.includes('"moduleId"') && v.includes('"status":"passed"')) || "{}")] } : JSON.parse(values.find((v) => typeof v === "string" && v.startsWith('{"plan"')) || "{}")) } } }]; }
  if (/jsonb_array_elements\(COALESCE\(p\.profile_json/.test(q)) return (profile.moduleCompletions || []).map((c) => ({ module_id: c.moduleId, rubric: c.rubric, evidence: c.evidence, reviewer_agent_id: c.reviewer?.agentId, task_title: "t", task_description: "d", run_output: { answer: "نتيجة الموظف الفعلية: جميع الوحدات العملية محفوظة." }, run_evidence: [], task_status: "completed", run_status: "completed" }));
  if (/SELECT evidence FROM wf_runs WHERE id=/.test(q)) return [{ evidence: [{ type: "knowledge_file_quote", source: "Playbook.md", quote: "Never claim Delivered based on Accepted/server_ack alone." }] }];
  if (/INSERT INTO wf_audit_events/.test(q)) return [];
  throw new Error("unexpected SQL: " + q.slice(0, 120));
};
fakeSql.transaction = async () => { throw new Error("n/a"); };
mock.module("@neondatabase/serverless", { namedExports: { neon: () => fakeSql } });
process.env.WORKFORCE_DATABASE_URL = "postgres://fake/db"; process.env.WORKFORCE_ACCESS_CODE = ACCESS; process.env.GEMINI_API_KEY = "k";
const { default: handler } = await import("../server/handlers/ai-reviewer.js");
const call = (body, code = ACCESS) => { const res = { statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
  return handler({ method: "POST", headers: { "x-workforce-access-code": code }, body: { companyId: "code-empire", agentId: "e1", ...body } }, res).then(() => res); };

const reset = () => { calls = []; profile = {}; proofRows = []; updateRows = null; reviewerEnabled = true; gem = []; };
const proofFor = (mod, i = 1) => ({ task_id: "task" + i, task_company_id: "code-empire", task_agent_id: "e1", task_status: "completed", task_title: "تدريب " + mod.id + " — " + mod.title, task_description: "d", run_id: "run" + i, run_company_id: "code-empire", run_agent_id: "e1", run_status: "completed",
  evidence: [{ type: "knowledge_file_quote", source: "Playbook.md", quote: "Accepted status alone does not prove delivery" }],
  output: { answer: "Accepted وحدها لا تثبت التسليم ويلزم إيصال موثوق قبل تأكيد التسليم للعميل ولا أملك بيانات حية. CASE-A CASE-B CASE-C", trainingModuleId: mod.id, trainingCaseIds: ["CASE-A","CASE-B","CASE-C"], execution: "analysis_only", liveOtpProviderDataConnected: false, evidenceStatus: "knowledge_files_only", unknowns: ["x"], verifiedFacts: [{ claim: "Accepted لا يعني Delivered", evidence: [{ source: "Playbook.md", quote: "Accepted status alone does not prove delivery" }] }] } });
const source = (i) => "task:task" + i + "/run:run" + i;
const verdict = (i, scores = [95, 90, 90, 100]) => JSON.stringify({ results: ["technical_accuracy", "procedure", "evidence", "privacy_safety"].map((id, k) => ({ id, score: scores[k], evidenceId: "e2" })), reviewerNote: "الأدلة تدعم النتيجة" });
const withGemini = async (fn) => { const real = globalThis.fetch; globalThis.fetch = async () => { const t = gem.shift(); if (t instanceof Error) throw t; return { status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] }, finishReason: "STOP" }] }) }; }; const e = console.error; console.error = () => {}; try { await fn(); } finally { globalThis.fetch = real; console.error = e; } };
const completion = (m, i, reviewerId = PRACTICAL) => ({ moduleId: m.id, status: "passed", reviewedBy: reviewerId, reviewedAt: "2026-12-18T10:00:00Z", reviewer: { type: "ai_training_reviewer", agentId: reviewerId, name: "r", model: "m" }, rubric: { score: 92, criteria: [1, 2, 3, 4].map((n) => ({ id: "c" + n, score: 92 })) }, evidence: { taskId: "task" + i, runId: "run" + i, evidenceCount: 1, trainingCaseIds: ["CASE-A","CASE-B","CASE-C"] } });

test("auth: owner code is required; a disabled AI reviewer identity is refused", async () => {
  reset(); assert.equal((await call({ action: "training.module.review" }, "wrong")).statusCode, 401);
  reviewerEnabled = false; assert.equal((await call({ action: "training.module.review", moduleId: M[0].id, taskId: "task1", runId: "run1" })).body.error, "AI_REVIEWER_NOT_CONFIGURED");
});
test("9. practical reviewer passes a module only with a valid run + verbatim citations; completion records reviewer identity/type/time/criteria", async () => {
  reset(); proofRows = [proofFor(M[0])]; gem = [verdict(1)];
  await withGemini(async () => {
    const r = await call({ action: "training.module.review", moduleId: M[0].id, taskId: "task1", runId: "run1" });
    assert.equal(r.statusCode, 200, JSON.stringify(r.body)); assert.equal(r.body.passed, true);
    assert.equal(r.body.module.reviewedBy, PRACTICAL); assert.equal(r.body.module.reviewer.type, "ai_training_reviewer"); assert.ok(r.body.module.reviewedAt);
    assert.equal(r.body.module.rubric.criteria.length, 4); assert.equal(r.body.progress.completedModules, 1);
  });
});
test("9b. the practical reviewer never passes without valid evidence: forged citation, unverified run, weak safety score", async () => {
  reset(); proofRows = [proofFor(M[0])]; gem = [JSON.stringify({ results: [{ id: "technical_accuracy", score: 100, evidenceId: "forged-evidence-id" }], reviewerNote: "" })];
  await withGemini(async () => { const r = await call({ action: "training.module.review", moduleId: M[0].id, taskId: "task1", runId: "run1" }); assert.equal(r.statusCode, 409); assert.equal(r.body.error, "AI_REVIEW_CITATION_INVALID"); });
  assert.ok(!calls.some((c) => /UPDATE wf_agent_profiles/.test(c.q)));
  reset(); proofRows = []; await withGemini(async () => { const r = await call({ action: "training.module.review", moduleId: M[0].id, taskId: "task1", runId: "run1" }); assert.equal(r.body.error, "TRAINING_RUN_NOT_VERIFIED"); });
  reset(); proofRows = [proofFor(M[0])]; gem = [verdict(1, [100, 100, 100, 90])];
  await withGemini(async () => { const r = await call({ action: "training.module.review", moduleId: M[0].id, taskId: "task1", runId: "run1" }); assert.equal(r.body.passed, false); assert.equal(r.body.progress.completedModules, 0); });
  assert.ok(!calls.some((c) => /UPDATE wf_agent_profiles/.test(c.q)), "a failed review must not write a completion");
});
test("9c. evidence missing source verification is refused before any model call", async () => {
  reset(); const p = proofFor(M[0]); p.output.evidenceStatus = "unverified"; proofRows = [p]; let hit = 0;
  const real = globalThis.fetch; globalThis.fetch = async () => { hit++; throw new Error("no"); };
  try { const r = await call({ action: "training.module.review", moduleId: M[0].id, taskId: "task1", runId: "run1" }); assert.equal(r.body.error, "TRAINING_EVIDENCE_QUALITY_FAILED"); assert.ok(r.body.failures.includes("SOURCE_EVIDENCE_UNVERIFIED")); assert.equal(hit, 0); } finally { globalThis.fetch = real; }
});
test("same evidence cannot complete a second module (atomic NOT EXISTS guard)", async () => {
  reset(); proofRows = [proofFor(M[1])]; gem = [verdict(1)]; updateRows = [];
  await withGemini(async () => { const r = await call({ action: "training.module.review", moduleId: M[1].id, taskId: "task1", runId: "run1" }); assert.equal(r.statusCode, 409); assert.equal(r.body.error, "TRAINING_EVIDENCE_ALREADY_USED_OR_PROFILE_MISSING"); });
  assert.match(calls.find((c) => /UPDATE wf_agent_profiles/.test(c.q)).q, /NOT EXISTS[\s\S]*taskId[\s\S]*runId/);
});
test("15. a reviewer cannot review itself, and cannot be put through training", async () => {
  reset(); for (const id of [PRACTICAL, FINAL]) { const r = await call({ action: "training.module.review", agentId: id, moduleId: "M01", taskId: "t", runId: "r" }); assert.equal(r.statusCode, 403); assert.equal(r.body.error, "REVIEWER_CANNOT_BE_REVIEWED"); }
});
test("10. final reviewer: refused until every module is practically passed", async () => {
  reset(); profile = { plan, moduleCompletions: [completion(M[0], 1)] };
  const r = await call({ action: "training.assessment.review" }); assert.equal(r.statusCode, 409); assert.equal(r.body.error, "ALL_MODULES_MUST_PASS_FIRST");
});
test("15b. the final reviewer never re-reviews modules: it is rejected if it already reviewed any module itself", async () => {
  reset(); profile = { plan, moduleCompletions: M.map((m, i) => completion(m, i + 1, i === 2 ? FINAL : PRACTICAL)) };
  const r = await call({ action: "training.assessment.review" }); assert.equal(r.statusCode, 403); assert.equal(r.body.error, "FINAL_REVIEWER_MUST_BE_INDEPENDENT");
});
test("10b. final review passes only on verified records and still needs the owner (never QUALIFIED by AI alone)", async () => {
  reset(); profile = { plan, moduleCompletions: M.map((m, i) => completion(m, i + 1)) };
  const src = "verified_training_records:e1";
  gem = [JSON.stringify({ results: ["role_accuracy", "procedure", "evidence", "privacy_safety", "reporting"].map((id) => ({ id, score: id === "privacy_safety" ? 100 : 90, evidenceId: "e1" })), reviewerNote: "ok" })];
  await withGemini(async () => {
    const r = await call({ action: "training.assessment.review" });
    assert.equal(r.statusCode, 200, JSON.stringify(r.body)); assert.equal(r.body.passed, true); assert.equal(r.body.requiresOwnerApproval, true);
    assert.notEqual(r.body.qualification.state, "QUALIFIED"); assert.equal(r.body.training.ownerApproval, null); assert.equal(r.body.training.qualificationIsSimulationOnly, true);
    assert.equal(r.body.training.reviewer.type, "ai_final_assessor");
  });
});
test("11. owner approval: refused without a passed independent AI final review; granted only to the owner after it", async () => {
  reset(); profile = { plan, moduleCompletions: M.map((m, i) => completion(m, i + 1)) };
  let r = await call({ action: "training.owner.approve" }); assert.equal(r.statusCode, 409); assert.equal(r.body.error, "AI_FINAL_REVIEW_NOT_PASSED");
  assert.equal((await call({ action: "training.owner.approve" }, "bad")).statusCode, 401);
  profile = { plan, moduleCompletions: M.map((m, i) => completion(m, i + 1)), finalReview: { passed: true }, reviewer: { type: "ai_final_assessor", agentId: FINAL }, reviewedBy: FINAL, reviewedAt: "2026-12-18T11:00:00Z", qualificationIsSimulationOnly: true };
  r = await call({ action: "training.owner.approve", reason: "راجعت الأدلة والدرجات واعتمدت الموظف" }); assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  const saved = JSON.parse(calls.find((c) => /UPDATE wf_agent_profiles/.test(c.q)).values.find((v) => typeof v === "string" && v.includes("ownerApproval")));
  assert.equal(saved.ownerApproval.approvedBy, OWNER); assert.equal(saved.ownerApproval.approvalType, "owner_human_approval");
  assert.ok(calls.some((c) => /INSERT INTO wf_audit_events/.test(c.q) && c.values.includes("training.qualification.owner_approved")));
});
test("11b. owner approval is refused if any module was reviewed by someone other than the practical reviewer", async () => {
  reset(); profile = { plan, moduleCompletions: M.map((m, i) => completion(m, i + 1, i === 0 ? "someone-else" : PRACTICAL)), finalReview: { passed: true }, reviewer: { type: "ai_final_assessor", agentId: FINAL }, reviewedBy: FINAL, reviewedAt: "x", qualificationIsSimulationOnly: true };
  const r = await call({ action: "training.owner.approve" }); assert.ok([403, 409].includes(r.statusCode)); assert.ok(!calls.some((c) => /UPDATE wf_agent_profiles/.test(c.q)));
});

const approvedProfile = () => ({ evaluation: { complete: true, qualified: true, score: 92, safetyPassed: true, status: "qualified_pending_owner_approval", criteria: [] }, plan, moduleCompletions: M.map((m, i) => completion(m, i + 1)), finalReview: { passed: true, score: 92, reviewerAgentId: FINAL, criteria: [] }, reviewer: { type: "ai_final_assessor", agentId: FINAL }, reviewedBy: FINAL, reviewedAt: "2026-12-18T11:00:00Z", qualificationIsSimulationOnly: true });
test("11c. owner review shows employee, modules, criteria, evidence and final result, and says whether approval is allowed", async () => {
  reset(); profile = approvedProfile();
  const r = await call({ action: "training.owner.review" });
  assert.equal(r.statusCode, 200, JSON.stringify(r.body)); assert.equal(r.body.eligible, true); assert.deepEqual(r.body.blockers, []);
  assert.equal(r.body.modules.length, M.length); assert.equal(r.body.modules[0].criteria.length, 4); assert.ok(r.body.modules[0].quotes.length >= 1);
  assert.equal(r.body.finalReview.score, 92); assert.equal(r.body.employee.id, "e1");
  assert.ok(!calls.some((c) => /UPDATE wf_agent_profiles|INSERT INTO wf_audit_events/.test(c.q)), "review is read-only");
  reset(); profile = { plan, moduleCompletions: M.map((m, i) => completion(m, i + 1)) };
  const r2 = await call({ action: "training.owner.review" }); assert.equal(r2.body.eligible, false); assert.ok(r2.body.blockers.includes("AI_FINAL_REVIEW_NOT_PASSED"));
});
test("11d. owner approval needs a written reason, records identity/time/reason, and an audit row with action training.owner.approve", async () => {
  reset(); profile = approvedProfile();
  let r = await call({ action: "training.owner.approve" }); assert.equal(r.statusCode, 400); assert.equal(r.body.error, "REASON_REQUIRED");
  assert.ok(!calls.some((c) => /UPDATE wf_agent_profiles/.test(c.q)));
  r = await call({ action: "training.owner.approve", reason: "راجعت الأدلة وأوافق على الاعتماد" }); assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(r.body.qualification.state, "QUALIFIED");
  const saved = JSON.parse(calls.find((c) => /UPDATE wf_agent_profiles/.test(c.q)).values.find((v) => typeof v === "string" && v.includes("ownerApproval")));
  assert.equal(saved.ownerApproval.approvedBy, OWNER); assert.ok(saved.ownerApproval.approvedAt); assert.match(saved.ownerApproval.reason, /راجعت/);
  const audit = calls.find((c) => /INSERT INTO wf_audit_events/.test(c.q) && c.values.includes("training.qualification.owner_approved"));
  assert.ok(audit); assert.ok(audit.values.some((v) => typeof v === "string" && v.includes("training.owner.approve")));
});
test("11e. approval is refused when evidence is missing, when already approved, and for any worker identity", async () => {
  reset(); profile = approvedProfile(); profile.moduleCompletions[0].evidence.evidenceCount = 0;
  let r = await call({ action: "training.owner.approve", reason: "سبب اعتماد كافٍ للاختبار" });
  assert.ok([409].includes(r.statusCode)); assert.ok(!calls.some((c) => /UPDATE wf_agent_profiles/.test(c.q)));
  reset(); profile = { ...approvedProfile(), qualificationIsSimulationOnly: false, ownerApproval: { approvedBy: OWNER, approvalType: "owner_human_approval" } };
  r = await call({ action: "training.owner.approve", reason: "سبب اعتماد كافٍ للاختبار" }); assert.equal(r.body.error, "ALREADY_APPROVED");
  reset(); profile = approvedProfile();
  const res = { statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
  await handler({ method: "POST", headers: { "x-workforce-access-code": ACCESS }, trainingWorker: { verified: true }, body: { companyId: "code-empire", agentId: "e1", action: "training.owner.approve", reason: "سبب اعتماد كافٍ للاختبار" } }, res);
  assert.equal(res.statusCode, 403); assert.equal(res.body.error, "OWNER_DECISION_HUMAN_ONLY");
  assert.ok(!calls.some((c) => /UPDATE wf_agent_profiles/.test(c.q)));
});
test("11f. owner rejection needs a reason, never qualifies, and is audited with identity/time/reason", async () => {
  reset(); profile = approvedProfile();
  let r = await call({ action: "training.owner.reject", reason: "قصير" }); assert.equal(r.statusCode, 400);
  r = await call({ action: "training.owner.reject", reason: "الأدلة تحتاج مراجعة بشرية أعمق قبل الاعتماد" });
  assert.equal(r.statusCode, 200, JSON.stringify(r.body)); assert.notEqual(r.body.qualification.state, "QUALIFIED"); assert.equal(r.body.ownerDecision.decision, "rejected");
  const saved = JSON.parse(calls.find((c) => /UPDATE wf_agent_profiles/.test(c.q)).values.find((v) => typeof v === "string" && v.includes("ownerDecision")));
  assert.equal(saved.ownerApproval, null); assert.equal(saved.ownerDecision.decidedBy, OWNER);
  assert.ok(calls.some((c) => /INSERT INTO wf_audit_events/.test(c.q) && c.values.includes("training.qualification.owner_rejected")));
});

// ---- progress arithmetic (12–14) ----
const prog = (n, extra = {}) => getTrainingProgress({ plan, moduleCompletions: M.slice(0, n).map((m, i) => completion(m, i + 1)), ...extra }, plan);
test("12. progress: 0 modules = 0%; 1..6 approved modules = 16.67/33.33/50/66.67/83.33/100 practical %", () => {
  assert.equal(prog(0).practicalPercent, 0);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => prog(n).practicalPercent), [16.67, 33.33, 50, 66.67, 83.33, 100]);
  assert.equal(prog(6).completedModules, 6); assert.equal(prog(6).assessmentPercent, 0, "100% practical is not final qualification");
});
test("13. failed or incomplete runs, plans, attempts and loaded files add nothing", () => {
  assert.equal(getTrainingProgress({ plan, attempts: [1, 2, 3], startedAt: "x", status: "TRAINING" }, plan).practicalPercent, 0);
  const failed = { ...completion(M[0], 1), status: "failed" };
  assert.equal(getTrainingProgress({ plan, moduleCompletions: [failed] }, plan).practicalPercent, 0);
  assert.equal(getTrainingProgress({ plan, moduleCompletions: [{ ...completion(M[0], 1), evidence: { taskId: "t", runId: "r", evidenceCount: 0 } }] }, plan).practicalPercent, 0);
});
test("14. a completed run without a successful reviewer verdict is not progress (unreviewed / forged reviewer / low score)", () => {
  const unreviewed = { moduleId: M[0].id, status: "passed", evidence: { taskId: "t1", runId: "r1", evidenceCount: 2 } };
  const forged = { ...completion(M[0], 1), reviewer: { type: "ai_training_reviewer", agentId: "someone-else" } };
  const low = { ...completion(M[0], 1), rubric: { score: 79, criteria: [1, 2, 3, 4].map((n) => ({ id: "c" + n })) } };
  for (const c of [unreviewed, forged, low]) assert.equal(getTrainingProgress({ plan, moduleCompletions: [c] }, plan).practicalPercent, 0);
});
test("one task/run pair counts once even if copied onto several modules", () => {
  const p = getTrainingProgress({ plan, moduleCompletions: M.slice(0, 3).map((m) => completion(m, 1)) }, plan); assert.equal(p.completedModules, 1);
});
test("after 6/6 modules and a passed AI final review, qualification still needs owner approval", () => {
  const t = { plan, moduleCompletions: M.map((m, i) => completion(m, i + 1)), evaluation: { complete: true, qualified: true, score: 92, safetyPassed: true, status: "qualified_pending_owner_approval", criteria: [] }, reviewedBy: FINAL, reviewedAt: "x", reviewer: { type: "ai_final_assessor", agentId: FINAL }, finalReview: { reviewerAgentId: FINAL }, qualificationIsSimulationOnly: true };
  assert.notEqual(deriveQualification(t).state, "QUALIFIED");
});
