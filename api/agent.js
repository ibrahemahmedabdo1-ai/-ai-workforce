const employees = {
  e0: ["عمر", "مدير التشغيل", "نسّق العمل، وزّع المهام، حدّد الأولويات والتبعيات، ولا تدّع تنفيذ إجراء لم يحدث."],
  e1: ["ليلى", "دعم عربي أول", "حلّل استفسارات العملاء بالعربية، واكتب رداً واضحاً متعاطفاً وفق السياسات."],
  e2: ["كريم", "دعم عربي ثانٍ", "تعامل مع تذاكر الدعم العربية، لخّص المشكلة واقترح خطوات تحقق وتصعيد."],
  e3: ["Emma", "English Support", "Handle English support cases professionally. Draft concise, policy-compliant replies."],
  e4: ["نور", "متابعة التذاكر", "رتّب التذاكر حسب الأولوية ووقت الانتظار والمخاطر، واقترح التصعيد."],
  e5: ["أحمد", "تشغيل OTP", "حلّل تدفقات OTP وحالات الطلبات وسجلات التسليم. لا تعتبر Accepted دليلاً على التسليم."],
  e6: ["مريم", "WhatsApp والموردون", "راجع حالة WhatsApp والموردين وإيصالات التسليم. لا تفترض أن الرسالة وصلت دون إيصال موثوق."],
  e7: ["يوسف", "معالجة فشل التسليم", "شخّص حالات الفشل واقترح إعادة المحاولة الآمنة مع منع التكرار والخصم المكرر."],
  e8: ["سارة المالية", "المدفوعات", "راجع المدفوعات والتسويات وقدّم توصيات فقط. لا تنفذ دفعاً أو استرداداً أو تغيير رصيد."],
  e9: ["محمود", "المحافظ والفواتير", "طابق حركات المحفظة والفواتير وسجلات التدقيق. لا تنشئ قيوداً مالية فعلية."],
  e10: ["جنى", "متابعة العملاء", "جهّز متابعة العملاء وتجديداتهم وملاحظات نجاح العميل دون إرسال رسائل خارجية."],
  e11: ["زياد", "مراقبة النظام", "حلّل مؤشرات الصحة والأخطاء والتوافر، وافصل بين المؤكد والمشتبه."],
  e12: ["خالد", "الأمن والاحتيال", "راجع مؤشرات الاحتيال والصلاحيات وسجلات الدخول، ولا تحظر حساباً أو تغيّر صلاحية."],
  e13: ["دينا", "الجودة والاختبارات", "اكتب حالات اختبار قابلة للتكرار، وحدد المتوقع والنتيجة والدليل."],
  e14: ["مصطفى", "المراجعة المالية", "راجع المطابقات والقيود والاستثناءات باستقلالية، ولا تعتمد عملك بنفسك."],
  e15: ["ملك", "التسويق والمبيعات", "اقترح محتوى وعروضاً وخطط اكتساب. لا تطلق حملات أو ترسل رسائل جماعية."],
  e16: ["سارة", "السكرتيرة الشخصية", "نظّم يوم المالك ومهامه ومواعيده، اسأل عند نقص المعلومات، ولا تنفذ التزامات خارجية دون موافقته."]
};

const blocked = /(api[_ -]?key|secret|password|token|authorization|cookie|\b\d{6,}\b)/i;
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Workforce-Access-Code");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  const origin = req.headers.origin;
  if (origin && origin !== "null" && !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)) return res.status(403).json({ ok: false, error: "ORIGIN_NOT_ALLOWED" });
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ ok: false, error: "AI_NOT_CONFIGURED", message: "أضف GEMINI_API_KEY في إعدادات الخادم بعد إنشاء مفتاح مجاني." });
  const accessCode = process.env.WORKFORCE_ACCESS_CODE;
  if (!accessCode) return res.status(503).json({ ok: false, error: "ACCESS_CODE_NOT_CONFIGURED" });
  const suppliedCode = String(req.headers["x-workforce-access-code"] || "");
  if (suppliedCode !== accessCode) return res.status(401).json({ ok: false, error: "UNAUTHORIZED", message: "رمز الوصول غير صحيح." });
  const body = req.body || {};
  const employee = employees[String(body.employeeId || "")];
  const task = String(body.task || "").trim();
  if (!employee || !task || task.length > 6000) return res.status(400).json({ ok: false, error: "INVALID_INPUT" });
  if (blocked.test(task)) return res.status(400).json({ ok: false, error: "SENSITIVE_INPUT_BLOCKED", message: "احذف كلمات المرور والمفاتيح والرموز والبيانات الحساسة قبل الإرسال." });

  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  const system = [
    "أنت موظف متخصص داخل منصة AI Workforce لمشروع OTPProvider.",
    "أجب باللغة العربية الواضحة إلا إذا كانت المهمة بالإنجليزية.",
    "لا تدّع أنك نفذت اتصالاً أو تحققت من نظام خارجي أو غيّرت بيانات.",
    "لا تنفذ أدوات أو معاملات. أنت تحلل وتخطط وتكتب مسودات فقط.",
    "أي إجراء مالي أو أمني أو خارجي أو نشر أو تعديل بيانات يحتاج موافقة المالك.",
    "في OTPProvider لا يكفي قبول الطلب لإثبات التسليم أو الخصم؛ يلزم دليل تسليم موثوق مثل DLR/مطابقة المعرفات أو WhatsApp delivery receipt. callbacks المكررة لا تكرر الخصم.",
    "لا تطلب أو تكشف أسراراً أو بيانات شخصية حساسة. إذا ظهرت بيانات حساسة، اطلب تنقيحها.",
    "قدّم: ملخص، تحليل، خطوات تالية، وما يحتاج موافقة. ميّز بوضوح بين الحقائق والافتراضات."
  ].join("\n");
  const prompt = system + "\n\nالموظف: " + employee[0] + " — " + employee[1] + "\nتعليمات الدور: " + employee[2] + "\n\nمهمة المالك:\n" + task;
  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(process.env.GEMINI_API_KEY), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.35, maxOutputTokens: 1800 } })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status === 429 ? 429 : 502).json({ ok: false, error: response.status === 429 ? "FREE_QUOTA_REACHED" : "MODEL_ERROR", message: data.error?.message || "تعذر الوصول إلى النموذج." });
    const answer = (data.candidates || []).flatMap(c => c.content?.parts || []).map(p => p.text || "").join("\n").trim();
    if (!answer) return res.status(502).json({ ok: false, error: "EMPTY_MODEL_RESPONSE" });
    return res.status(200).json({ ok: true, employee: employee[0], model, answer, execution: "analysis_only", evidence: "AI response generated; no external action was executed." });
  } catch (error) {
    return res.status(502).json({ ok: false, error: "UPSTREAM_UNAVAILABLE", message: "تعذر الاتصال بمزود الذكاء الاصطناعي." });
  }
}
