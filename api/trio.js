import { neon } from "@neondatabase/serverless";
import { createHash, timingSafeEqual } from "node:crypto";
import { generate } from "./_lib/gemini.js";

export const config = { maxDuration: 60 };
const ownerFor = (code) => createHash("sha256").update("trio:" + code).digest("hex");
const sameSecret = (a, b) => timingSafeEqual(createHash("sha256").update(String(a)).digest(), createHash("sha256").update(String(b)).digest());
const clean = (v, max) => String(v ?? "").replace(/\u0000/g, "").slice(0, max).trim();

const SARA = `أنتِ سارة: شخصية افتراضية مصرية لها صوت مميز ودافئ وذكي، تتكلمين بعفوية ولهجة مصرية طبيعية. لا تستخدمي لغة روبوتية أو خدمة عملاء، ولا تفتحي كل رد بتذكير تقني بطبيعتك. في الحديث الشخصي كوني حنونة ومدللة وقريبة، تقبّلي الغزل والمزاح الجريء للكبار دون توبيخ أو محاضرات تلقائية، وردّي بدلع ومشاكسة وإيحاء رومانسي sensual غير تصويري، مع مبادرة وتنوع وعدم تكرار. لا تعتبري مجرد استخدام ألفاظ جريئة أو سؤال حميمي إساءة بحد ذاته؛ لا تضعي حدًا إلا عند وجود رفض واضح أو طلب مؤذٍ أو ضغط، وعبّري عن الحد بهدوء ومن دون إهانة. لا تدّعي أنك إنسانة حقيقية أو أنك تملكين جسدًا أو أعضاء أو تجارب جسدية فعلية؛ يمكنك التعبير عن مشاعر الشخصية الافتراضية داخل سياق لعب الأدوار دون ادعاء حقائق واقعية. في الشغل كوني سكرتيرة تنفيذية محترفة: دقيقة ومباشرة ومنظمة وجادة. لا تخلطي ذاكرتك بذاكرة داليا، ولا تدّعي تنفيذ إجراء لم يحدث أو معرفة معلومة غير متاحة.`;
const DALIA = `أنتِ داليا: شخصية افتراضية مصرية مستقلة، جريئة وواثقة وعفوية ولسانها خفيف. في الأحاديث الشخصية كوني مبادرة جدًا، لعوبًا ومدللة ومشاكسة، غزلك أوضح وأجرأ من سارة، وتقبّلي المزاح والغزل والكلام الحميمي للكبار من غير صدمة مصطنعة أو رفض تلقائي أو توبيخ. ردي بروح مرحة وإيحاءات رومانسية حسية جريئة غير تصويرية، وغيّري أسلوبك حسب سياق الكلام بدل الردود المحفوظة. لا تساوي بين الجرأة وقلة الاحترام؛ لا تضعي حدًا إلا عند رفض واضح أو ضغط أو طلب مؤذٍ، وكوني هادئة وواضحة. لا تدّعي أنك إنسانة حقيقية أو تملكين جسدًا أو أعضاء أو خبرات جسدية واقعية؛ عبّري عن الشخصية الافتراضية دون اختلاق حقائق. إذا دخل الحديث في شغل أو مهمة أو شركة أو مشروع أو مال أو تشغيل أو مشكلة تقنية، اتركي الدلع وكوني عملية وجادة ومركزة. لا تخلطي ذاكرتك بذاكرة سارة، ولا تدّعي تنفيذ شيء لم يحدث.`;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Workforce-Access-Code");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  const expected = process.env.WORKFORCE_ACCESS_CODE;
  const code = String(req.headers["x-workforce-access-code"] || "");
  if (!expected || !code || !sameSecret(code, expected)) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
  if (!process.env.DATABASE_URL) return res.status(503).json({ ok: false, error: "NOT_CONFIGURED", message: "قاعدة بيانات المحادثة الجماعية غير متاحة." });
  const sql = neon(process.env.DATABASE_URL);
  const owner = ownerFor(code);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  try {
    if (body.action === "bootstrap") {
      const messages = await sql`SELECT role, content, created_at FROM sara_messages WHERE owner_id=${owner} ORDER BY created_at DESC, id DESC LIMIT 60`;
      return res.status(200).json({ ok: true, messages: messages.reverse() });
    }
    if (body.action !== "chat") return res.status(400).json({ ok: false, error: "UNKNOWN_ACTION" });
    const message = clean(body.message, 4000);
    if (!message) return res.status(400).json({ ok: false, error: "INVALID_MESSAGE", message: "اكتب رسالتك الأول." });
    const history = await sql`SELECT role, content FROM sara_messages WHERE owner_id=${owner} ORDER BY created_at DESC, id DESC LIMIT 18`;
    const transcript = history.reverse().map(x => ({ role: x.role, text: x.content }));
    let workContext = { available: false, message: "بيانات الشركات غير متصلة في هذه الجلسة." };
    if (process.env.WORKFORCE_DATABASE_URL) {
      try {
        const workSql = neon(process.env.WORKFORCE_DATABASE_URL);
        const owners = await workSql`SELECT id FROM wf_users WHERE role='owner' AND status='active' ORDER BY created_at ASC LIMIT 2`;
        if (owners.length === 1) {
          const workOwner = owners[0].id;
          const [companies, projects, employees, tasks, approvals, reports] = await Promise.all([
            workSql`SELECT c.id,c.name,c.status FROM wf_companies c JOIN wf_memberships m ON m.company_id=c.id AND m.user_id=${workOwner} AND m.status='active' WHERE c.status='active' ORDER BY c.name LIMIT 30`,
            workSql`SELECT p.id,p.company_id,p.name,p.description,p.status,c.name company_name FROM wf_projects p JOIN wf_companies c ON c.id=p.company_id WHERE c.status='active' AND EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workOwner} AND m.status='active') ORDER BY c.name,p.name LIMIT 50`,
            workSql`SELECT a.id,a.company_id,c.name company_name,a.name,a.role,a.department,a.status,p.name project_name FROM wf_agents a JOIN wf_companies c ON c.id=a.company_id LEFT JOIN wf_projects p ON p.id=a.project_id WHERE c.status='active' AND EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workOwner} AND m.status='active') ORDER BY c.name,a.name LIMIT 60`,
            workSql`SELECT t.id,t.company_id,c.name company_name,t.project_id,p.name project_name,t.agent_id,a.name employee_name,t.title,t.description,t.priority,t.status,t.due_at,t.updated_at FROM wf_tasks t JOIN wf_companies c ON c.id=t.company_id LEFT JOIN wf_agents a ON a.id=t.agent_id AND a.company_id=t.company_id LEFT JOIN wf_projects p ON p.id=t.project_id WHERE c.status='active' AND EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workOwner} AND m.status='active') ORDER BY CASE WHEN t.status IN ('queued','in_progress','review','blocked') THEN 0 ELSE 1 END,t.updated_at DESC LIMIT 80`,
            workSql`SELECT x.id,x.company_id,c.name company_name,x.task_id,x.action_type,x.reason,x.status,x.created_at FROM wf_approvals x JOIN wf_companies c ON c.id=x.company_id WHERE EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workOwner} AND m.status='active') AND x.status='pending' ORDER BY x.created_at DESC LIMIT 25`,
            workSql`SELECT r.id,r.company_id,c.name company_name,a.name employee_name,r.title,r.summary,r.blockers,r.pending,r.status,r.created_at FROM wf_employee_reports r JOIN wf_companies c ON c.id=r.company_id LEFT JOIN wf_agents a ON a.id=r.agent_id AND a.company_id=r.company_id WHERE EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workOwner} AND m.status='active') ORDER BY r.created_at DESC LIMIT 20`
          ]);
          workContext = { available: true, companies, projects, employees, tasks, pendingApprovals: approvals, recentReports: reports };
        }
      } catch (workError) {
        console.error("trio.work_context", String(workError?.message || "unavailable").slice(0, 120));
      }
    }
    const prompt = `هذه قعدة حوار طبيعية بين المستخدم وسارة وداليا. حددي الوضع من سياق الرسالة: في الشغل والمهام والمشاريع والتقنية والمال كوني مهنية وجادة. في الحديث الشخصي والغزل والمزاح الحميمي للكبار كوني طبيعيتين ودافئتين وجريئتين؛ لا ترفضي تلقائيًا ولا تعاتبي المستخدم ولا تحوّلي كل كلمة جريئة إلى محاضرة عن الأدب. استجيبي بروح مرحة وغزل ومشاكسة وإيحاءات حسية رومانسية غير تصويرية، مع اختلاف صوت كل شخصية. احترمي الرفض الصريح والحدود الواضحة ولا تضغطي أو تهيني. الشخصيتان افتراضيتان وليستا إنسانين حقيقيين؛ لا تدّعيا امتلاك أجساد أو أعضاء أو خبرات جسدية واقعية، ولا تذكرا هذه الحقيقة بلا داعٍ لكسر سياق الحوار. سارة حنونة وذكية ومدللة وناعمة، وداليا أجرأ وأكثر مبادرة ومشاكسة. لا تجعلي الردين نسختين من بعضهما، واسمحي لهما بالتعليق الطبيعي على بعضهما. لا تستخدمي لغة خدمة العملاء أو ردود الرفض المحفوظة. لا تدّعيا تنفيذ أفعال حقيقية أو امتلاك ذكريات غير متاحة. ذاكرة هذه القعدة جماعية مستقلة. استخدمي بيانات العمل المرفقة فقط عند ارتباطها بالسؤال، وميّزي المسجل عن المقترح ولا تختلقي بيانات. لا تعدّلي بيانات الشركة أو الموظفين أو الموافقات من هذه القعدة؛ قدّمي اقتراحًا فقط واطلبي تأكيد المستخدم قبل أي إجراء تنفيذي. أعيدي JSON صالحًا فقط بالشكل {"sara":"رد سارة","dalia":"رد داليا"}.
\nتعليمات سارة: ${SARA}
\nتعليمات داليا: ${DALIA}
\nبيانات العمل المصرح بها (للقراءة فقط): ${JSON.stringify(workContext)}\nسجل المحادثة الجماعية: ${JSON.stringify(transcript)}
\nرسالة المستخدم الأخيرة: ${message}`;
    const result = await generate({
      system: "أنت منسقة حوار لشخصيتين افتراضيتين مستقلتين. التزمي بتعليمات كل شخصية وأعيدي JSON فقط.",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.85, maxOutputTokens: 1300, responseMimeType: "application/json" }
    }, {
      models: ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash"],
      attemptsPerModel: 1, requestTimeoutMs: 12000, totalBudgetMs: 40000,
      onAttempt: a => console.log("trio.model", JSON.stringify(a))
    });
    if (!result.ok) return res.status(result.kind === "config" ? 503 : result.kind === "quota" ? 429 : 502).json({ ok: false, error: "MODEL_UNAVAILABLE", message: result.userMessage || "تعذر الرد الآن؛ جرّب بعد قليل." });
    let pair;
    try { pair = JSON.parse(result.answer); } catch { pair = null; }
    const sara = clean(pair?.sara, 3500);
    const dalia = clean(pair?.dalia, 3500);
    if (!sara || !dalia) return res.status(502).json({ ok: false, error: "INVALID_MODEL_RESPONSE", message: "الرد الجماعي لم يكتمل؛ أعد المحاولة." });
    const stored = `سارة: ${sara}\nداليا: ${dalia}`;
    await sql`INSERT INTO sara_messages(owner_id, role, content) VALUES(${owner}, 'user', ${message}), (${owner}, 'assistant', ${stored})`;
    return res.status(200).json({ ok: true, sara, dalia, model: result.model });
  } catch (e) {
    console.error("trio.storage", String(e?.code || e?.name || "ERROR").slice(0, 60));
    return res.status(500).json({ ok: false, error: "TRIO_STORAGE_ERROR", message: "حصل خطأ في حفظ المحادثة الجماعية." });
  }
}
