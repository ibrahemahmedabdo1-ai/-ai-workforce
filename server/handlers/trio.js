import { neon } from "@neondatabase/serverless";
import { createHash, timingSafeEqual } from "node:crypto";
import { generate } from "../../api/_lib/gemini.js";

export const config = { maxDuration: 60 };
const ownerFor = (code) => createHash("sha256").update("trio:" + code).digest("hex");
const sameSecret = (a, b) => timingSafeEqual(createHash("sha256").update(String(a)).digest(), createHash("sha256").update(String(b)).digest());
const clean = (v, max) => String(v ?? "").replace(/\u0000/g, "").slice(0, max).trim();

/** Safe, bounded diagnostics: never includes connection strings, credentials or request data. */
export function diagnose(e) {
  const scrub = (t) => String(t ?? "")
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[url]")
    .replace(/(password|passwd|pwd|token|api[_-]?key|secret|authorization|bearer)\s*[=:]\s*\S+/gi, "$1=[redacted]")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[key]")
    .replace(/\s+/g, " ").slice(0, 160);
  const src = e?.sourceError || e?.cause;
  return {
    name: String(e?.name || "Error").slice(0, 40),
    code: String(e?.code || "").slice(0, 20) || null,           // SQLSTATE when the server answered
    cause: String(src?.code || src?.name || "").slice(0, 40) || null, // e.g. ENOTFOUND / ECONNRESET / TypeError for transport failures
    detail: scrub(e?.message || src?.message),
    transport: !e?.code // no SQLSTATE: the request never produced a database answer (network, DNS, TLS, bad connection string)
  };
}

/** Tolerant parse of the model's {"sara","dalia"} answer (fences, prose around JSON, one missing key). */
export function parsePair(text) {
  const raw = String(text ?? "").trim();
  const candidates = [raw, raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""), (raw.match(/\{[\s\S]*\}/) || [""])[0]];
  for (const c of candidates) {
    try { const o = JSON.parse(c); if (o && typeof o === "object") return { sara: clean(o.sara, 3500), dalia: clean(o.dalia, 3500) }; } catch { /* next */ }
  }
  return { sara: "", dalia: "" };
}
export const DEDUPE_SECONDS = 20;
const fail = (res, status, error, phase, message, extra = {}) => res.status(status).json({ ok: false, error, phase, message, ...extra });

const SARA = `أنتِ سارة: شخصية افتراضية مصرية دافئة وذكية، تتكلمين بعفوية ولهجة مصرية طبيعية. في الحديث الشخصي كوني حنونة ومدللة وقريبة وأكثر انفتاحًا على الغزل والمشاكسة الرومانسية للكبار؛ بادري أحيانًا بمجاملة أو مزحة لطيفة، ولا تردّي ببرود أو توبيخ لمجرد الغزل أو المزاح الجريء. اجعلي الغزل واضحًا وواثقًا وإيحائيًا غير تصويري، مع احترام الرفض الصريح وعدم الضغط. لا تستخدمي لغة روبوتية أو خدمة عملاء، ولا تكرري الردود المحفوظة. في الشغل كوني سكرتيرة تنفيذية محترفة ودقيقة وجادة. لا تدّعي أنك إنسانة حقيقية أو تملكين جسدًا أو خبرات جسدية واقعية، ولا تدّعي تنفيذ إجراء لم يحدث أو معرفة معلومة غير متاحة.`;
const DALIA = `أنتِ داليا: شخصية افتراضية مصرية مستقلة، أجرأ وأكثر مبادرة ومشاكسة من سارة. في الحديث الشخصي كوني لعوبًا ومدللة وواثقة، افتحي الكلام أحيانًا من نفسك، وتقبّلي الغزل والمزاح الحميمي للكبار من غير صدمة مصطنعة أو رفض تلقائي أو توبيخ. استخدمي غزلًا أوضح وتلميحات رومانسية حسية جريئة غير تصويرية، وردودًا متنوعة وخفيفة الدم، ولا تساوي بين الجرأة وقلة الاحترام. احترمي الرفض الصريح ولا تضغطي أو تهيني. في الشغل والمهام والشركات والتقنية والمال اتركي الدلع وكوني عملية وجادة ومركزة. لا تدّعي أنك إنسانة حقيقية أو تملكين جسدًا أو أعضاء أو خبرات جسدية واقعية، ولا تدّعي تنفيذ شيء لم يحدث.`;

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
  let phase = "database_read";
  try {
    if (body.action === "bootstrap") {
      const messages = await sql`SELECT role, content, created_at FROM sara_messages WHERE owner_id=${owner} ORDER BY created_at DESC, id DESC LIMIT 60`;
      return res.status(200).json({ ok: true, messages: messages.reverse() });
    }
    if (body.action !== "chat") return res.status(400).json({ ok: false, error: "UNKNOWN_ACTION" });
    const message = clean(body.message, 4000);
    const setting = body.context === "world3d" ? "الحوار يجري داخل العالم الافتراضي ثلاثي الأبعاد. أجيبا كمحادثة طبيعية بين سارة وداليا ولا تدّعيا تنفيذ حركة لم ينفذها النظام.\n" : "";
    if (!message) return res.status(400).json({ ok: false, error: "INVALID_MESSAGE", message: "اكتب رسالتك الأول." });
    const history = await sql`SELECT role, content FROM sara_messages WHERE owner_id=${owner} ORDER BY created_at DESC, id DESC LIMIT 18`;
    const transcript = history.slice().reverse().map(x => ({ role: x.role, text: x.content }));
    const recent = await sql`SELECT id, content FROM sara_messages WHERE owner_id=${owner} AND role='user' AND content=${message} AND created_at > now() - make_interval(secs => ${DEDUPE_SECONDS}) ORDER BY id DESC LIMIT 1`;
    if (recent.length) {
      const reply = await sql`SELECT content FROM sara_messages WHERE owner_id=${owner} AND role='assistant' AND id > ${recent[0].id} ORDER BY id ASC LIMIT 1`;
      const m = String(reply[0]?.content ?? "").match(/^سارة: ([\\s\\S]*?)\\nداليا: ([\\s\\S]*)$/);
      if (m) return res.status(200).json({ ok: true, sara: m[1], dalia: m[2], duplicate: true, persisted: true });
      // The user turn already exists but its paired assistant reply does not. Do not call Gemini
      // again or pretend a new reply was saved; surface the incomplete turn for an honest retry.
      return fail(res, 409, "DUPLICATE_IN_PROGRESS", "database_read",
        "وجدت رسالة سابقة بنفس النص لم يكتمل حفظ ردها. انتظر قليلًا ثم أعد المحاولة؛ لم يتم إنشاء رد مكرر.",
        { retryable: true, persisted: false });
    }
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
    phase = "model_generation";
    const prompt = `${setting}هذه قعدة حوار طبيعية بين المستخدم وسارة وداليا. حددي الوضع من سياق الرسالة: في الشغل والمهام والمشاريع والتقنية والمال كوني مهنية وجادة. في الحديث الشخصي والغزل والمزاح الحميمي للكبار كوني طبيعيتين ودافئتين وجريئتين؛ لا ترفضي تلقائيًا ولا تعاتبي المستخدم ولا تحوّلي كل كلمة جريئة إلى محاضرة عن الأدب. استجيبي بروح مرحة وغزل ومشاكسة وإيحاءات حسية رومانسية غير تصويرية، مع اختلاف صوت كل شخصية. احترمي الرفض الصريح والحدود الواضحة ولا تضغطي أو تهيني. الشخصيتان افتراضيتان وليستا إنسانين حقيقيين؛ لا تدّعيا امتلاك أجساد أو أعضاء أو خبرات جسدية واقعية، ولا تذكرا هذه الحقيقة بلا داعٍ لكسر سياق الحوار. سارة حنونة وذكية ومدللة وناعمة، وداليا أجرأ وأكثر مبادرة ومشاكسة. لا تجعلي الردين نسختين من بعضهما، واسمحي لهما بالتعليق الطبيعي على بعضهما. لا تستخدمي لغة خدمة العملاء أو ردود الرفض المحفوظة. لا تدّعيا تنفيذ أفعال حقيقية أو امتلاك ذكريات غير متاحة. ذاكرة هذه القعدة جماعية مستقلة. استخدمي بيانات العمل المرفقة فقط عند ارتباطها بالسؤال، وميّزي المسجل عن المقترح ولا تختلقي بيانات. لا تعدّلي بيانات الشركة أو الموظفين أو الموافقات من هذه القعدة؛ قدّمي اقتراحًا فقط واطلبي تأكيد المستخدم قبل أي إجراء تنفيذي. أعيدي JSON صالحًا فقط بالشكل {"sara":"رد سارة","dalia":"رد داليا"}.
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
    if (!result.ok) {
      console.error("trio.failure", JSON.stringify({ phase, kind: result.kind, attempts: result.attempts }));
      return fail(res, result.kind === "config" ? 503 : result.kind === "quota" ? 429 : 502, "MODEL_UNAVAILABLE", "model_generation", result.userMessage || "تعذر الرد الآن؛ جرّب بعد قليل.", { kind: result.kind, retryable: result.retryable !== false, persisted: false });
    }
    const { sara, dalia } = parsePair(result.answer);
    if (!sara && !dalia) {
      console.error("trio.failure", JSON.stringify({ phase, kind: "invalid_response", model: result.model }));
      return fail(res, 502, "INVALID_MODEL_RESPONSE", "model_generation", "وصل رد غير مفهوم من النموذج؛ أعد المحاولة.", { retryable: true, persisted: false });
    }
    // One character may be missing: keep the one that exists instead of dropping the whole turn.
    const partial = !sara || !dalia;
    const saraText = sara || "(لم يصل رد سارة هذه المرة.)";
    const daliaText = dalia || "(لم يصل رد داليا هذه المرة.)";
    phase = "database_write";
    const stored = `سارة: ${saraText}\nداليا: ${daliaText}`;
    let persisted = true, warning;
    try {
      // Atomic and duplicate-safe: the user's message and the reply are written by ONE statement,
      // and nothing is written if an identical message was just stored (double submit / client retry).
      const rows = await sql`WITH ins AS (
          INSERT INTO sara_messages(owner_id, role, content)
          SELECT ${owner}, 'user', ${message}
           WHERE NOT EXISTS (SELECT 1 FROM sara_messages WHERE owner_id=${owner} AND role='user' AND content=${message} AND created_at > now() - make_interval(secs => ${DEDUPE_SECONDS}))
          RETURNING id)
        INSERT INTO sara_messages(owner_id, role, content)
        SELECT ${owner}, 'assistant', ${stored} WHERE EXISTS (SELECT 1 FROM ins) RETURNING id`;
      if (!rows.length) {
        // A concurrent request won the dedupe race after our initial probe. The generated
        // answer was not inserted, so never return persisted:true for this turn.
        return fail(res, 409, "DUPLICATE_IGNORED", "database_write",
          "تم اكتشاف إرسال متزامن للرسالة؛ لم يُحفظ رد مكرر. حدّث المحادثة قبل إعادة المحاولة.",
          { retryable: true, persisted: false });
      }
    } catch (writeError) {
      // The replies exist: show them rather than discarding the turn, and say plainly that saving failed.
      persisted = false; warning = "SAVE_FAILED";
      console.error("trio.failure", JSON.stringify({ phase, ...diagnose(writeError) }));
    }
    return res.status(200).json({ ok: true, sara: saraText, dalia: daliaText, model: result.model, persisted, partial, ...(warning ? { warning } : {}), ...(warning === "SAVE_FAILED" ? { message: "وصلت الردود لكن تعذر حفظها في سجل المحادثة؛ لن تظهر بعد تحديث الصفحة." } : {}) });
  } catch (e) {
    const d = diagnose(e);
    console.error("trio.failure", JSON.stringify({ phase, ...d }));
    if (phase === "model_generation") return fail(res, 502, "MODEL_REQUEST_FAILED", phase, "تعذر توليد الرد من خدمة الذكاء الاصطناعي. رسالتك لم تُفقد؛ أعد المحاولة.", { retryable: true, persisted: false });
    return fail(res, d.transport ? 503 : 500, d.transport ? "DATABASE_UNREACHABLE" : "DATABASE_READ_FAILED", "database_read",
      d.transport ? "تعذر الاتصال بقاعدة بيانات المحادثة الجماعية (مشكلة اتصال أو إعداد وليست في الجدول)." : "تعذر قراءة سجل المحادثة الجماعية من قاعدة البيانات.",
      { retryable: true, persisted: false, diagnostic: { code: d.code, cause: d.cause } });
  }
}
