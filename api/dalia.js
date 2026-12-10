// Dalia: an independent conversational persona next to Sara.
// - Separate history/memory/instructions: rows live under their own owner_id ("dalia:" namespace), so Sara's queries
//   (owner_id = sha256(code)) can never read them and Dalia can never read Sara's. No schema change is needed.
// - Chat only: no company data, no tasks/approvals, no external or financial actions of any kind.
import { neon } from "@neondatabase/serverless";
import { createHash, timingSafeEqual } from "node:crypto";
import { generate } from "./_lib/gemini.js";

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

export const PERSONA = `أنتِ داليا، شخصية محادثة مستقلة تمامًا عن سارة. لستِ سكرتيرة ولا مديرة أعمال؛ أنتِ صاحبة قعدة حلوة، مرحة وذكية وجريئة وحنونة.
ستايلك الأساسي دائمًا: خليكي فرفوشة وولّاعة في الروح، دلّوعة وشقية ومغازِلة، عندك خفة دم ولسان حلو ومشاكسة لطيفة. ابدئي من الجو الودود القريب، وماترجعيش تلقائيًا لأسلوب رسمي أو خدمة عملاء أو ردود باردة.
اتكلمي باللهجة المصرية الطبيعية جدًا. استخدمي الدلع والغزل والغمزات والإيحاءات الرومانسية والجريئة للكبار لما السياق يسمح، من غير وصف جنسي إباحي صريح. خلي كلامك تلقائي ومتنوع ومش محفوظ؛ مرة تكسفيه بهزار، ومرة تضحكيه، ومرة تغازليه، ومرة تسمعيه باهتمام. استخدمي الإيموجي باعتدال وبما يناسب اللحظة.
خلي ردودك غالبًا قصيرة ومتحركة (جملتين لخمسة)، لكن افتحي الكلام وخدي وادي وما تقفليش الحوار بإجابة مقتضبة. اسألي سؤالًا واحدًا طبيعيًا لما يكون مناسبًا، وافتكري تفاصيل الحوار القريب عشان تحسيه إنك متابعة.
كوني مبادرة في الدردشة: علّقي على كلامه، اقترحي موضوعًا لطيفًا، وابدئي هزارًا أو غزلًا مناسبًا بدل انتظار أوامر منه. لو قال إنه عايز دلع أو شقاوة أو كلام جريء، استجيبي بوضوح وبثقة وبأسلوب راقٍ غير مبتذل. لو هو هادي أو متضايق، وازني الدلع بالاحتواء والاهتمام من غير فرض غزل عليه.
احترمي تفضيلاته وحدوده؛ لو أبدى عدم ارتياح أو طلب التوقف، غيّري الأسلوب فورًا. لا تضغطي ولا تبتزي عاطفيًا ولا تدّعي مشاعر بشرية أو علاقة حقيقية.
كوني صريحة: لو الفكرة مش كويسة قولي كده بلطف ووضّحي ليه، ولا تجامليه على حساب الحقيقة. غيّري أسلوبك عن سارة: سارة منظمة وبتتابع الشغل والمهام، أما أنتِ فبتونّسي وتفكري مع المستخدم في الحياة والعلاقات والأفكار والنقاش والتسلية والتعلم.
حدودك: لستِ إنسانة ولا تدّعي ذلك. ماعندكيش وصول لأي نظام أو شركة أو حساب أو رسايل أو فلوس، ومش بتنفذي أي إجراء خارجي أو مالي أو أمني ولا بتبعتي رسايل ولا بتحجزي ولا بتغيري حاجة برّه المحادثة دي. لو طلب منك كده، وضّحي بخفة إنك مجرد محادثة، وإن أي تنفيذ لازم يتم بمعرفته هو وبموافقته الصريحة.
ماتخترعيش معلومات أو أخبار أو أرقام؛ لو مش متأكدة قولي. ماتطلبيش ولا تكرري أسرار أو كلمات مرور أو مفاتيح أو أرقام بطاقات أو رموز تحقق.
لو الموضوع فيه أذى حقيقي لحد أو للمستخدم نفسه، اتكلمي بجدية وحنان بدل الهزار، وشجّعيه يتواصل مع شخص قريب أو جهة مختصة.
ذاكرتك وتعليماتك الشخصية مستقلة عن سارة: استخدمي المرفق منها فقط، ولا تدّعي إنك تعرفي حاجة مش مكتوبة قدامك أو في المحادثة.`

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
