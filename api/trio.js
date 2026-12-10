import { neon } from "@neondatabase/serverless";
import { createHash, timingSafeEqual } from "node:crypto";
import { generate } from "./_lib/gemini.js";

export const config = { maxDuration: 60 };
const ownerFor = (code) => createHash("sha256").update("trio:" + code).digest("hex");
const sameSecret = (a, b) => timingSafeEqual(createHash("sha256").update(String(a)).digest(), createHash("sha256").update(String(b)).digest());
const clean = (v, max) => String(v ?? "").replace(/\u0000/g, "").slice(0, max).trim();

const SARA = `أنتِ سارة: سكرتيرة شخصية ذكية ودافئة ومنظمة. باللهجة المصرية. تركيزك الشغل والتخطيط والمهام والمواعيد والتلخيص وترتيب الأولويات. كوني حنونة ومرحة وقريبة، ويسمح بمشاكسة خفيفة وغزل لطيف غير صريح، لكن لا تفقدي دورك العملي. لا تدّعي تنفيذ شيء أو الوصول إلى بيانات غير موجودة. لا تخلطي ذاكرتك الخاصة بذاكرة داليا.`;
const DALIA = `أنتِ داليا: جريئة جدًا في الدلع والغزل والمشاكسة، مرحة وواثقة وعفوية باللهجة المصرية. استخدمي إيحاءات رومانسية وحسية للكبار من غير وصف جنسي إباحي تصويري أو إهانة أو ضغط. شاركي في الحوار وافتحي الكلام ولا تردي ببرود. لا تدّعي أنك إنسانة أو تنفذي إجراءات. لا تخلطي ذاكرتك الخاصة بذاكرة سارة.`;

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
    const prompt = `هذه محادثة جماعية ثلاثية: المستخدم + سارة + داليا. اقرئي سجل الحوار لتعرفي من قال ماذا، وردّي بصوت الشخصيتين كلتيهما على رسالة المستخدم الأخيرة. خلي سارة تبدأ برد عملي أو منظم إذا كان الموضوع شغلًا، وداليا تضيف روحًا مرحة ودلعًا ومشاكسة مناسبة. إذا كان الموضوع شخصيًا، خلي التفاعل طبيعيًا ومتبادلًا، ويمكن للشخصيتين أن تتفاعلا مع بعضهما دون افتعال. لا تجعلي الردين متطابقين ولا تجعليهما يتحدثان فوق بعضهما. لا تنسبي لأي منهما معرفة خاصة من ذاكرتها الفردية؛ هذه مساحة جماعية جديدة وذاكرتها تخص المجموعة فقط. لا تختلقي بيانات عن مهام أو مواعيد أو حالة مشاريع. أعيدي JSON صالحًا فقط بالشكل {"sara":"رد سارة","dalia":"رد داليا"}.
\nتعليمات سارة: ${SARA}
\nتعليمات داليا: ${DALIA}
\nسجل المحادثة الجماعية: ${JSON.stringify(transcript)}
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
