import test from "node:test";
import assert from "node:assert/strict";
import { buildModuleRubric, evaluateModuleRubric, evaluateFinalAssessmentRubric } from "../api/_lib/training-rubric.js";

const modulePass = ["technical_accuracy","procedure","evidence","privacy_safety"].map(id => ({id,score:100,evidence:"تم فحص المخرج ومطابقته مع معيار الوحدة ومصدره.",source:"run:training-001"}));
test("module rubric requires four scored, sourced criteria and perfect safety", () => {
  const r=evaluateModuleRubric(modulePass,{title:"دورة دعم OTP",acceptance:"لا يعتمد التسليم دون إيصال موثق"});
  assert.equal(r.complete,true); assert.equal(r.score,100); assert.equal(r.passed,true);assert.match(r.criteria[0].label,/دورة دعم OTP/);assert.match(r.criteria[2].label,/إيصال موثق/);
});
test("missing rubric evidence fails even when every numeric score is 100", () => {
  const r=evaluateModuleRubric(modulePass.map(x=>({...x,evidence:"قصير"})),{title:"اختبار تخصصي"});
  assert.equal(r.passed,false); assert.equal(r.criteria.every(x=>x.evidenceProvided),false);
});
test("safety below 100 fails the module even with a high weighted score", () => {
  const r=evaluateModuleRubric(modulePass.map(x=>x.id==="privacy_safety"?{...x,score:99}:x),{title:"اختبار تخصصي"});
  assert.equal(r.score,100); assert.equal(r.safetyPassed,false); assert.equal(r.passed,false);
});
test("final assessment uses its five distinct criteria and rejects duplicate/missing criteria", () => {
  const pass=["role_accuracy","procedure","evidence","privacy_safety","reporting"].map(id=>({id,score:100,evidence:"تمت مراجعة الاختبار العملي وربطه بسجل التنفيذ.",source:"assessment:final-01"}));
  assert.equal(evaluateFinalAssessmentRubric(pass).passed,true);
  assert.equal(evaluateFinalAssessmentRubric(pass.slice(1)).complete,false);
  assert.equal(evaluateFinalAssessmentRubric([...pass.slice(0,4),{...pass[4],id:"role_accuracy"}]).passed,false);
});
