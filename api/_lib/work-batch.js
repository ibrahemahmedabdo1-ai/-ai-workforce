// First INTERNAL work batch for the OTPProvider project. Inputs are this workspace's own operational data
// (task/run/audit statistics) and its knowledge files — never customer data. Outputs are drafts for owner review.
export const BATCH_JOBS = {
  e0:   { title: "تقرير تشغيل داخلي", ctx: ["tasks", "runs", "audit"], ask: "اكتب تقرير تشغيل داخليًا موجزًا: ما الذي يعمل، المخاطر، المتابعات، وما ينتظر موافقة المالك. اعتمد على الأرقام أدناه فقط." },
  e11:  { title: "ملخص مراقبة النظام", ctx: ["runs", "models", "audit"], ask: "لخّص صحة النظام من أخطاء التشغيل ونشاط المزودين أدناه، وصنّف الأعطال بالأولوية واقترح الإجراء الأول لكل عطل دون تنفيذ." },
  e4:   { title: "ترتيب المهام المفتوحة", ctx: ["tasks", "open"], ask: "رتّب المهام المفتوحة أدناه بالأولوية والأثر، واقترح مالكًا مناسبًا لكل مهمة وما يلزم تصعيده." },
  e7:   { title: "تحليل أسباب فشل التشغيل", ctx: ["runs", "models"], ask: "حلّل أنماط الفشل أدناه: ما الذي يثبته الرقم وما لا يثبته، والسبب المحتمل، وسياسة إعادة محاولة آمنة بلا تكرار." },
  e6:   { title: "جودة مزودي النماذج", ctx: ["models", "runs"], ask: "قيّم أداء كل مزود/نموذج من الأرقام أدناه (نجاح/فشل)، وأيّها يستحق الأولوية أو الحذر، وما الذي لا يمكن الجزم به." },
  e5:   { title: "مراجعة ملف مرجع OTP", ctx: [], knowledge: true, ask: "راجع ملفات المعرفة المرفقة المتعلقة بتشغيل OTP وحدد الغموض والنقاط الناقصة وقواعد التسليم التي تحتاج توضيحًا، مع اقتباس السطر المعني." },
  agent_otp_multilingual_support: { title: "مراجعة دليل الدعم متعدد اللغات", ctx: [], knowledge: true, ask: "راجع دليل الدعم المرفق: أين يحتاج توضيحًا للعميل بالعربية/الإنجليزية/الروسية/الإسبانية/الألمانية/الصينية؟ اقترح صياغة أوضح لثلاث عبارات مع بيان ما لا يجوز وعده." },
  e1:   { title: "مراجعة دليل الدعم العربي", ctx: [], knowledge: true, ask: "راجع دليل الدعم المرفق من منظور الدعم العربي: عبارات ملتبسة، صياغات ردود أوضح (مسودات)، وأخطاء شائعة يجب تجنبها." },
  e2:   { title: "Support playbook review (English)", ctx: [], knowledge: true, ask: "Review the attached support playbook for English support: ambiguous rules, clearer draft wording for three common replies, and promises that must never be made. Write in English." },
  e8:   { title: "قائمة تحقق للمدفوعات", ctx: [], knowledge: true, ask: "من ملفات المعرفة المرفقة أعدّ قائمة تحقق مالية داخلية (مطابقة، تكرار، استثناءات) تُعرض على المالك، مع اقتباس مصدر كل بند ودون أي تنفيذ." },
  e9:   { title: "قائمة تحقق للمحفظة والفواتير", ctx: [], knowledge: true, ask: "من ملفات المعرفة المرفقة أعدّ قائمة تحقق لمطابقة المحفظة والفواتير ومنع الخصم المكرر، مع اقتباس مصدر كل بند ودون أي تعديل رصيد." },
  "ce-backend": { title: "مراجعة تقنية للأخطاء والتكامل", ctx: ["runs", "audit"], knowledge: true, ask: "من الأرقام وملفات المعرفة أدناه: ما الأخطاء التقنية المتكررة، ما الفرضية الأرجح لكل منها، وما خطوة التحقق التالية؟ دون نشر أو تعديل." },
  e15:  { title: "مسودة تعريف بالخدمة", ctx: [], knowledge: true, ask: "اكتب مسودة تعريف موجز بخدمة OTPProvider لاستخدام داخلي، بمعلومات واردة في ملفات المعرفة فقط ودون أي وعد غير مذكور. حدّد ما يحتاج موافقة المالك قبل أي نشر." },
};

const fmt = (rows, f) => (rows && rows.length ? rows.map(f).join("\n") : "لا توجد بيانات");
export function contextText(kinds, data) {
  const blocks = [];
  if (kinds.includes("tasks")) blocks.push("حالات المهام (عدد):\n" + fmt(data.taskStats, r => `- ${r.status}: ${r.n}`));
  if (kinds.includes("open")) blocks.push("مهام مفتوحة (عنوان — حالة):\n" + fmt(data.openTasks, r => `- ${String(r.title).slice(0, 110)} — ${r.status}`));
  if (kinds.includes("runs")) blocks.push("أخطاء التشغيل آخر 14 يومًا (خطأ: عدد):\n" + fmt(data.failures, r => `- ${String(r.error).slice(0, 60)}: ${r.n}`));
  if (kinds.includes("models")) blocks.push("تشغيلات حسب النموذج والحالة آخر 14 يومًا:\n" + fmt(data.models, r => `- ${r.model} / ${r.status}: ${r.n}`));
  if (kinds.includes("audit")) blocks.push("أحداث التدقيق آخر 7 أيام (نوع: عدد):\n" + fmt(data.audit, r => `- ${r.event_type}: ${r.n}`));
  return blocks.join("\n\n");
}
export function batchDescription(key, job, data) {
  const head = `[دفعة:${key}] [v2]\nمهمة عمل داخلية لمشروع OTPProvider. بيانات داخلية فقط؛ لا بيانات عملاء. المخرج مسودة لمراجعة المالك، دون أي إجراء خارجي أو مالي.\n\n`;
  const ctx = contextText(job.ctx || [], data);
  const knowledge = job.knowledge ? "\n\nاستند إلى ملفات المعرفة المرفقة بالنظام عند التشغيل واقتبس منها.\n" : "";
  return (head + "المطلوب: " + job.ask + (ctx ? "\n\nالبيانات:\n" + ctx : "") + knowledge).slice(0, 3990);
}
export const BATCH_KEY = /^[a-z0-9]{6,24}$/;
