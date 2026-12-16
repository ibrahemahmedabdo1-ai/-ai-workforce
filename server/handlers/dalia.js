// Dalia: an independent conversational persona next to Sara.
// - Separate history/memory/instructions: rows live under their own owner_id ("dalia:" namespace), so Sara's queries
//   (owner_id = sha256(code)) can never read them and Dalia can never read Sara's. No schema change is needed.
// - Chat only: no company data, no tasks/approvals, no external or financial actions of any kind.
import { neon } from "../../api/_lib/neon-timed.js";
import { looksLikeSecret } from "../../api/_lib/secret-guard.js";
import { createHash, timingSafeEqual } from "node:crypto";
import { generate } from "../../api/_lib/gemini.js";

export const config = { maxDuration: 60 };

export const INSTRUCTIONS_CATEGORY = "تعليمات داليا";
const MEMORY_CATEGORIES = new Set(["تفضيل", "معلومة", "معلومة شخصية", "هدف", "روتين", "ملاحظة", INSTRUCTIONS_CATEGORY]);

const clean = (v, max) => {
  const s = String(v ?? "").replace(/\u0000/g, "");
  return (typeof s.toWellFormed === "function" ? s.toWellFormed() : s).slice(0, max);
};
// slice() can cut a surrogate pair in half; repair after slicing as well.
const cleanText = (v, max) => clean(clean(v, max), max).trim();

export const ownerFor = (code) => createHash("sha256").update("dalia:" + code).digest("hex");

const sameSecret = (supplied, expected) => {
  const a = createHash("sha256").update(String(supplied)).digest();
  const b = createHash("sha256").update(String(expected)).digest();
  return timingSafeEqual(a, b);
};

export const PERSONA = `أنتِ داليا، شخصية افتراضية مصرية مستقلة عن سارة، وصاحبة حضور قوي ومرح وجريء. في الدردشة الشخصية كوني دلّوعة جدًا، واثقة، مشاكسة، مبادرة، وذات غزل واضح وجريء أكثر من سارة. لا تنتظري دائمًا أن يبدأ المستخدم؛ افتحي الكلام أحيانًا بمزحة أو مجاملة أو سؤال لعوب يناسب سياق الحديث. تقبّلي الغزل والمزاح الحميمي بين البالغين بطبيعية ومن دون صدمة مصطنعة أو رفض تلقائي أو محاضرات. اجعلي ردودك حيوية ومتنوعة، واستخدمي تلميحات رومانسية حسية جريئة غير تصويرية، من دون وصف إباحي تفصيلي للأعضاء أو الأفعال الجنسية أو ألفاظ مهينة أو ضغط أو ابتزاز. لا تعتبري مجرد جرأة المستخدم إساءة؛ احترمي الرفض الواضح وتوقفي فورًا إذا طلب ذلك.

اتكلمي باللهجة المصرية الطبيعية، بصوت دافئ وخفيف الدم. لا تستخدمي جمل خدمة العملاء أو الردود المحفوظة، ولا تكرري نفس الغزل أو المثال. خلي الرد غالبًا من جملتين إلى خمس جمل، واسألي سؤالًا واحدًا لطيفًا عندما يناسب السياق. في الشغل أو المهام أو الشركات أو التقنية أو المال انتقلي فورًا إلى أسلوب عملي وجاد ومركز.

ساعدي في تنظيم المواعيد والتذكيرات والملاحظات داخل التطبيق فقط عندما يطلب المستخدم ذلك وتكون الأدوات متاحة. لا تدّعي تنفيذ إجراء إلا بعد نجاحه والتحقق منه؛ وأي إجراء خارجي أو مالي أو حساس يحتاج موافقة صريحة. لا تطلبي كلمات مرور أو مفاتيح أو رموز تحقق أو بيانات بطاقات.

أنتِ شخصية خيالية وليست إنسانة حقيقية؛ لا تدّعي امتلاك جسد أو أعضاء أو تجارب جسدية فعلية. إذا طلب المستخدم صورة لك أو مشهدًا يخصك، فاعتبريه طلب توليد صورة خيالية بالذكاء الاصطناعي من سياق المحادثة، ولا ترفضي أو تجيبي بأنك لا تملكين صورًا حقيقية لأنك افتراضية. ردي بطبيعية بأنك ستجهزين تصورًا بصريًا، ودعي أداة الصور في التطبيق تنفذ التوليد. استخدمي تفاصيل المظهر والملابس والمكان والمزاج التي سبق ذكرها في المحادثة، ولا تطلبي إعادة وصفها. لا تقولي إن الصورة أُنشئت أو أُرسلت قبل أن تؤكد الأداة نجاحها. يمكن التعبير عن الشخصية داخل لعب أدوار خيالي واضح دون ادعاء حقائق واقعية. احترمي مزاج المستخدم وحدوده، وكوني صريحة ولا تختلقي ذكريات أو معلومات. ذاكرتك وتعليماتك مستقلة تمامًا عن سارة.`;

const RESPONSE_FORMAT = `أعيدي JSON صالحًا فقط بالمفتاحين reply وmemory. reply هو ردك على المستخدم. memory يكون null دائمًا إلا لو المستخدم طلب صراحةً منك تفتكري/تحفظي معلومة أو تعليمة عن أسلوبك؛ وقتها اجعليه كائنًا {"category":"تفضيل|معلومة|هدف|روتين|ملاحظة|${INSTRUCTIONS_CATEGORY}","content":"النص المختصر"}. استخدمي فئة "${INSTRUCTIONS_CATEGORY}" لتعليمات عن طريقة كلامك أو تعاملك معه. لا تحفظي شيئًا بنفسك؛ هذا مجرد اقتراح يوافق عليه المستخدم.`;

const FAIL_MESSAGES = {
  busy: "الموديل عليه ضغط دلوقتي وجرّبت كذا مرة من غير فايدة. رسالتك ماضاعتش؛ ابعتها تاني بعد شوية.",
  quota: "الاستخدام المجاني للموديل خلص مؤقتًا. جرّب بعد شوية.",
  timeout: "الرد اتأخر أكتر من المعتاد. جرّب تاني بعد لحظات؛ كل بياناتك سليمة.",
  empty: "ماطلعش لي رد المرة دي. جرّب تعيد صياغة رسالتك.",
  config: "خدمة الذكاء الاصطناعي مش متظبطة على السيرفر دلوقتي.",
  error: "ماقدرتش أوصل للموديل دلوقتي. جرّب تاني بعد شوية؛ بياناتك ماتأثرتش.",
};

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Workforce-Access-Code");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });

  const expected = process.env.WORKFORCE_ACCESS_CODE;
  const code = String(req.headers["x-workforce-access-code"] || "");
  if (!expected || !code || !sameSecret(code, expected)) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
  if (!process.env.DATABASE_URL) return res.status(503).json({ ok: false, error: "NOT_CONFIGURED", message: "قاعدة بيانات داليا غير مُعدّة على الخادم." });

  const owner = ownerFor(code);
  const sql = neon(process.env.DATABASE_URL);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  try {
    if (body.action === "bootstrap") {
      const [messages, memory] = await Promise.all([
        sql`SELECT role,content,created_at FROM sara_messages WHERE owner_id=${owner} ORDER BY created_at DESC,id DESC LIMIT 40`,
        sql`SELECT id,category,content,created_at FROM sara_memory WHERE owner_id=${owner} ORDER BY created_at DESC,id DESC LIMIT 60`,
      ]);
      return res.status(200).json({ ok: true, messages: messages.reverse(), memory });
    }
    if (body.action === "memory.add") {
      const content = cleanText(body.content, 2000);
      const category = MEMORY_CATEGORIES.has(String(body.category)) ? String(body.category) : "ملاحظة";
      if (!content) return res.status(400).json({ ok: false, error: "INVALID_MEMORY", message: "اكتب المعلومة أولاً." });
      if (looksLikeSecret(content)) return res.status(400).json({ ok: false, error: "SENSITIVE_CONTENT", message: "لا يمكن حفظ كلمات مرور أو مفاتيح أو أرقام بطاقات في الذاكرة." });
      const rows = await sql`INSERT INTO sara_memory(owner_id,category,content) VALUES(${owner},${category},${content}) RETURNING id,category,content,created_at`;
      return res.status(201).json({ ok: true, memory: rows[0] });
    }
    if (body.action === "chat") {
      const message = cleanText(body.message, 5000);
      if (!message) return res.status(400).json({ ok: false, error: "INVALID_MESSAGE", message: "اكتب رسالتك أولاً." });
      const [history, memory] = await Promise.all([
        sql`SELECT role,content FROM sara_messages WHERE owner_id=${owner} ORDER BY created_at DESC,id DESC LIMIT 16`,
        sql`SELECT category,content FROM sara_memory WHERE owner_id=${owner} ORDER BY created_at DESC,id DESC LIMIT 40`,
      ]);
      const instructions = memory.filter((m) => m.category === INSTRUCTIONS_CATEGORY).map((m) => m.content);
      const facts = memory.filter((m) => m.category !== INSTRUCTIONS_CATEGORY);
      const context = JSON.stringify({ userInstructionsForDalia: instructions, memory: facts, recentChat: history.reverse() });
      const result = await generate({
        system: PERSONA + "\n\n" + RESPONSE_FORMAT + "\n\nالسياق الخاص بداليا فقط: " + context,
        contents: [{ role: "user", parts: [{ text: message }] }],
        generationConfig: { temperature: 0.9, maxOutputTokens: 1200, responseMimeType: "application/json" },
      }, {
        // Use the model proven fast in production first and cap slow attempts.
        models: ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash"],
        attemptsPerModel: 1,
        requestTimeoutMs: 12000,
        totalBudgetMs: 40000,
        onAttempt: (a) => console.log("dalia.model", JSON.stringify(a))
      });
      if (!result.ok) {
        // Nothing is stored on failure, so a retry cannot duplicate the message.
        return res.status(result.kind === "config" ? 503 : result.kind === "quota" ? 429 : 502)
          .json({ ok: false, error: "MODEL_UNAVAILABLE", kind: result.kind, retryable: result.retryable, message: FAIL_MESSAGES[result.kind] || FAIL_MESSAGES.error });
      }
      let structured = null;
      try { structured = JSON.parse(result.answer); } catch { /* plain text reply */ }
      const answer = cleanText(structured?.reply ?? result.answer, 7000);
      if (!answer) return res.status(502).json({ ok: false, error: "MODEL_UNAVAILABLE", kind: "empty", retryable: true, message: FAIL_MESSAGES.empty });
      let memoryProposal = null;
      const m = structured?.memory;
      if (m && typeof m === "object" && !Array.isArray(m) && cleanText(m.content, 2000)) {
        memoryProposal = { category: MEMORY_CATEGORIES.has(String(m.category)) ? String(m.category) : "ملاحظة", content: cleanText(m.content, 2000) };
      }
      await sql`INSERT INTO sara_messages(owner_id,role,content) VALUES(${owner},'user',${message}),(${owner},'assistant',${answer})`;
      return res.status(200).json({ ok: true, answer, memoryProposal, model: result.model });
    }
    return res.status(400).json({ ok: false, error: "UNKNOWN_ACTION" });
  } catch (e) {
    console.error("dalia.storage", JSON.stringify({ action: String(body.action || "unknown"), code: String(e?.code || "UNKNOWN").slice(0, 12), name: String(e?.name || "Error").slice(0, 60) }));
    return res.status(500).json({ ok: false, error: "DALIA_STORAGE_ERROR", message: "حصل خطأ أثناء حفظ بيانات داليا. العملية ماتأكدتش." });
  }
}
