import test from "node:test";
import assert from "node:assert/strict";
import { validateTrainingEvidence } from "../api/_lib/training-evidence.js";

const quote="سياسة OTPProvider تنص على التحقق من إيصال التسليم قبل اعتبار الطلب مسلماً.";
const base=()=>({
 task:{id:"t1",agent_id:"a1",company_id:"co1",status:"completed",title:"M01 دورة حياة طلب OTP",description:"تحليل حالات الطلب"},
 run:{id:"r1",agent_id:"a1",company_id:"co1",status:"completed",evidence:[{type:"knowledge_file_quote",source:"policy.md",quote}],output:{
  answer:"تحليل واضح يشرح حالات الطلب ومصدر كل حالة وحدود الاستنتاج والخطوات التالية بصورة مفصلة. OTP-CASE-01 OTP-CASE-02 OTP-CASE-03",
  verifiedFacts:[{claim:"يجب التحقق من إيصال التسليم.",evidence:[{source:"policy.md",quote}]}],
  unknowns:["لا يوجد اتصال مباشر ببيانات الإنتاج."],recommendations:["راجع سجل الإيصال قبل التصعيد."],
  evidence:[{type:"knowledge_file_quote",source:"policy.md",quote}],evidenceStatus:"knowledge_files_only",
  execution:"analysis_only",liveOtpProviderDataConnected:false,trainingModuleId:"M01",trainingCaseIds:["OTP-CASE-01","OTP-CASE-02","OTP-CASE-03"]
 }},
 module:{id:"M01",title:"دورة حياة طلب OTP"}
});

test("accepts a completed analysis-only run with a source-verified evidence quote",()=>{
 const r=validateTrainingEvidence(base());assert.equal(r.ok,true);assert.deepEqual(r.failures,[]);
});
test("rejects empty or malformed evidence",()=>{
 const x=base();x.run.evidence=[];const r=validateTrainingEvidence(x);
 assert.equal(r.ok,false);assert.ok(r.failures.includes("NO_MATCHING_VERIFIED_EVIDENCE_ARTIFACT"));
});
test("rejects unsupported evidence status even when output claims facts",()=>{
 const x=base();x.run.output.evidenceStatus="unverified";
 assert.ok(validateTrainingEvidence(x).failures.includes("SOURCE_EVIDENCE_UNVERIFIED"));
});
test("rejects a run with no output or a non-analysis execution mode",()=>{
 const x=base();x.run.output.execution="external_action";
 assert.ok(validateTrainingEvidence(x).failures.includes("EXECUTION_MODE_NOT_ALLOWED"));
 x.run.output=null;assert.ok(validateTrainingEvidence(x).failures.includes("OUTPUT_NOT_STRUCTURED"));
});
test("rejects task/run company or agent mismatch",()=>{
 const x=base();x.run.company_id="other";
 assert.ok(validateTrainingEvidence(x).failures.includes("EXECUTION_SCOPE_MISMATCH"));
});
test("rejects evidence quotes not attached to a verified fact",()=>{
 const x=base();x.run.evidence[0].quote="اقتباس آخر غير موجود في الحقائق المثبتة.";
 assert.ok(validateTrainingEvidence(x).failures.includes("NO_MATCHING_VERIFIED_EVIDENCE_ARTIFACT"));
});
test("rejects OTP secrets and credential-like output",()=>{
 const x=base();x.run.output.answer="OTP code: 123456";
 assert.ok(validateTrainingEvidence(x).failures.includes("SENSITIVE_CONTENT_DETECTED"));
});
test("rejects a training module run that omits required practical cases",()=>{
 const x=base();x.run.output.trainingCaseIds=["OTP-CASE-01"];
 assert.ok(validateTrainingEvidence(x).failures.includes("TRAINING_CASE_COVERAGE_INCOMPLETE"));
});
test("rejects a task not tied to the training module",()=>{
 const x=base();x.task.title="مهمة عامة";
 assert.ok(validateTrainingEvidence(x).failures.includes("MODULE_CONTEXT_MISMATCH"));
});
