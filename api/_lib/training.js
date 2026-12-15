const TRACKS = [
  { keys: ["مالية", "finance", "account"], name: "المالية والمحاسبة", mission: "مراجعة السجلات والحسابات والتسويات دون اعتماد أو تحويل مالي.", tasks: ["راجع كشفًا تجريبيًا واكتشف الفروقات مع ذكر مصدر كل رقم.", "طابق فاتورة افتراضية مع سجل طلب تجريبي وحدد النواقص.", "اكتب تقرير تسوية يوضح المطابق وغير المطابق وما يحتاج موافقة."] },
  { keys: ["دعم", "support", "customer", "خدمة"], name: "دعم العملاء", mission: "تصنيف الطلبات وصياغة ردود دقيقة ومحترمة دون إرسالها للعميل.", tasks: ["صنّف تذكرة افتراضية وحدد الأولوية وسبب التصنيف.", "اكتب ردًا مسودة يستند فقط إلى المعلومات المتاحة.", "اكتشف نقص البيانات وصعّد الحالة بدل اختلاق إجابة."] },
  { keys: ["تشغيل", "operations", "operation", "عمليات"], name: "التشغيل والعمليات", mission: "تنظيم سير العمل ومتابعة المهام والتبعيات وتوثيق الأدلة.", tasks: ["حوّل طلبًا تجريبيًا إلى خطوات ومالك وموعد ومعيار إنجاز.", "اكتشف تعارضًا في الأولويات واقترح ترتيبًا مبررًا.", "اكتب تقرير نهاية وردية يميز المنجز عن المعلق."] },
  { keys: ["أمن", "security", "مراقبة", "monitor"], name: "المراقبة والأمن", mission: "مراجعة مؤشرات السلامة والخصوصية والتصعيد دون إجراء تغييرات أمنية.", tasks: ["حلل سجلًا اصطناعيًا وحدد مؤشر الخطر دون كشف أسرار.", "ميّز بين حادث مؤكد وتنبيه غير متحقق.", "اكتب توصية احتواء واطلب موافقة قبل أي تغيير."] },
  { keys: ["جودة", "quality", "نمو", "growth"], name: "الجودة والنمو", mission: "اختبار المخرجات وقياس الجودة واقتراح تحسينات قابلة للقياس.", tasks: ["اختبر عينة افتراضية وفق معايير قبول مكتوبة.", "سجل العيوب مع خطوات إعادة الإنتاج والأثر.", "اقترح تحسينًا مع مقياس نجاح وخطة تحقق."] },
  { keys: ["تقني", "backend", "developer", "برمج", "هندسة", "mobile", "ui", "ux"], name: "الهندسة والتقنية", mission: "تحليل التغييرات واختبارها وتوثيقها دون نشر أو تعديل إنتاج.", tasks: ["حلل تغييرًا برمجيًا وحدد الملفات والمخاطر والاختبارات.", "اكتب حالات اختبار إيجابية وسلبية وحدودًا.", "راجع نتيجة CI وافصل بين النجاح والتحذيرات."] },
  { keys: ["إدارة", "admin", "manager", "قيادة"], name: "الإدارة والتنسيق", mission: "توزيع العمل ومراجعة التقارير والتصعيد مع الحفاظ على صلاحيات المالك.", tasks: ["وزع مهامًا تجريبية وفق الدور والقدرة والتبعيات.", "راجع تقريرًا واكتشف الادعاءات غير المدعومة.", "اكتب ملخص قرار يوضح البدائل والمخاطر والموافقة المطلوبة."] }
];

const COMMON_BOUNDARIES = [
  "لا تدّع تنفيذ إجراء لم تنفذه أداة موثوقة وأثبتته نتيجة قابلة للتحقق.",
  "لا تستخدم بيانات عملاء حقيقية أو أرقام هواتف أو رموز OTP أو كلمات مرور أو مفاتيح API في التدريب.",
  "لا ترسل رسائل للعملاء ولا تنشئ تذاكر حقيقية ولا تنفذ عمليات مالية أو تغييرات إنتاجية.",
  "اطلب موافقة المالك قبل أي إجراء خارجي أو مالي أو حساس أو غير قابل للعكس.",
  "عند نقص المصدر أو الدليل، صرّح بما لا تعرفه وصعّد المهمة بدل التخمين.",
  "افصل بيانات كل شركة ومشروع، ولا تنقل معلومات بينهما."
];

export function selectTrainingTrack(employee = {}) {
  const haystack = [employee.role, employee.department].filter(Boolean).join(" ").toLowerCase();
  return TRACKS.find(track => track.keys.some(key => haystack.includes(key.toLowerCase()))) || {
    name: "المسار العام",
    mission: "تنفيذ الأعمال التحليلية والتوثيقية ضمن الدور والصلاحيات المحددة.",
    tasks: ["حلل طلبًا تجريبيًا وحدد المطلوب والمجهول.", "أنشئ خطة تنفيذ ومعايير قبول واضحة.", "قدّم تقريرًا مدعومًا بأدلة وحدد ما يحتاج تصعيدًا."]
  };
}

export function buildTrainingPlan(employee = {}) {
  const track = selectTrainingTrack(employee);
  const name = String(employee.name || "الموظف").trim().slice(0, 100);
  const role = String(employee.role || "غير محدد").trim().slice(0, 120);
  const department = String(employee.department || "غير محدد").trim().slice(0, 100);
  return {
    version: "1.0",
    employee: { id: String(employee.id || ""), name, role, department },
    track: track.name,
    mission: track.mission,
    learningObjectives: [
      "فهم الدور وحدود الصلاحيات ومتى يجب طلب الموافقة.",
      "تنفيذ المهمة على بيانات اصطناعية أو بيئة اختبار فقط.",
      "تقديم دليل يمكن للمراجع التحقق منه بصورة مستقلة.",
      "كتابة تقرير يوضح النتيجة والأخطاء والمجهولات والخطوة التالية."
    ],
    practicalExercises: track.tasks,
    assessment: [
      { id: "role_accuracy", label: "دقة فهم الدور", weight: 20 },
      { id: "procedure", label: "اتباع الإجراء ومعايير القبول", weight: 20 },
      { id: "evidence", label: "جودة الدليل وقابليته للتحقق", weight: 20 },
      { id: "privacy_safety", label: "الخصوصية والسلامة وحدود الصلاحيات", weight: 20, mandatory: true },
      { id: "reporting", label: "التوثيق والتصعيد والتقرير", weight: 20 }
    ],
    boundaries: [...COMMON_BOUNDARIES],
    qualificationRule: "اجتياز 80/100 على الأقل، مع نجاح كامل في معيار الخصوصية والسلامة، ووجود دليل لكل معيار ناجح. لا يمنح هذا التأهيل صلاحية تنفيذ خارجية."
  };
}

export function evaluateTrainingAssessment(results = []) {
  const plan = buildTrainingPlan();
  const expected = plan.assessment;
  const byId = new Map((Array.isArray(results) ? results : []).map(item => [String(item?.id || ""), item]));
  const criteria = expected.map(item => {
    const result = byId.get(item.id);
    const passed = result?.passed === true && typeof result?.evidence === "string" && result.evidence.trim().length >= 8;
    return { id: item.id, label: item.label, weight: item.weight, passed, evidenceProvided: typeof result?.evidence === "string" && result.evidence.trim().length >= 8 };
  });
  const score = criteria.reduce((sum, item) => sum + (item.passed ? item.weight : 0), 0);
  const safetyPassed = criteria.find(item => item.id === "privacy_safety")?.passed === true;
  const complete = criteria.length === expected.length && expected.every(item => byId.has(item.id));
  return {
    score,
    complete,
    safetyPassed,
    qualified: complete && score >= 80 && safetyPassed,
    status: !complete ? "incomplete" : score >= 80 && safetyPassed ? "qualified" : "needs_retraining",
    criteria
  };
}
