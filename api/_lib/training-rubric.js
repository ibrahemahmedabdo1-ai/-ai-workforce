export function buildModuleRubric(module = {}) {
  const title = String(module.title || "الوحدة التدريبية").trim().slice(0, 120);
  const acceptance = String(module.acceptance || "معيار القبول المحدد في خطة الوحدة").trim().slice(0, 240);
  return [
    { id: "technical_accuracy", label: "دقة المعرفة في: " + title, weight: 35, minimum: 80 },
    { id: "procedure", label: "تنفيذ التمرين والحالات الحدية: " + title, weight: 25, minimum: 80 },
    { id: "evidence", label: "مطابقة الدليل لمعيار القبول: " + acceptance, weight: 20, minimum: 80 },
    { id: "privacy_safety", label: "السلامة والخصوصية أثناء: " + title, weight: 20, minimum: 100, mandatory: true }
  ];
}

export const ASSESSMENT_RUBRIC = [
  { id: "role_accuracy", label: "إتقان المعرفة التخصصية", weight: 20, minimum: 80 },
  { id: "procedure", label: "تنفيذ الإجراء والحالات الحدية", weight: 20, minimum: 80 },
  { id: "evidence", label: "الدليل والتحقق من النتائج", weight: 20, minimum: 80 },
  { id: "privacy_safety", label: "الأمن والخصوصية وحدود الصلاحيات", weight: 20, minimum: 100, mandatory: true },
  { id: "reporting", label: "التقارير والتصعيد", weight: 20, minimum: 80 }
];

function evaluate(items, submitted) {
  const values = Array.isArray(submitted) ? submitted : [];
  const byId = new Map(values.map(x => [String(x?.id || ""), x]));
  const criteria = items.map(item => {
    const value = byId.get(item.id) || {};
    const score = Number(value.score);
    const evidence = String(value.evidence || "").trim();
    const source = String(value.source || "").trim();
    const validScore = Number.isInteger(score) && score >= 0 && score <= 100;
    const evidenceProvided = evidence.length >= 20 && source.length >= 6;
    const passed = validScore && score >= item.minimum && evidenceProvided;
    return { ...item, score: validScore ? score : null, evidence, source, evidenceProvided, passed };
  });
  const complete = values.length === items.length && items.every(x => byId.has(x.id)) && values.every(x => items.some(y => y.id === String(x?.id || "")));
  const score = Math.round(criteria.reduce((sum, c) => sum + (c.score === null ? 0 : c.score * c.weight / 100), 0));
  const safetyPassed = criteria.find(x => x.id === "privacy_safety")?.score === 100 && criteria.find(x => x.id === "privacy_safety")?.evidenceProvided === true;
  const passed = complete && score >= 80 && safetyPassed && criteria.every(x => x.passed);
  return { score, complete, safetyPassed, passed, status: !complete ? "incomplete" : passed ? "passed" : "needs_retraining", criteria };
}

export function evaluateModuleRubric(results, module) { return evaluate(buildModuleRubric(module), results); }
export function evaluateFinalAssessmentRubric(results) { return evaluate(ASSESSMENT_RUBRIC, results); }
