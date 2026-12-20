// Execution of one practical training run: bounded, retried only where retrying can help, and fully recorded.
// Pure with respect to I/O: the model call and the sleep function are injected, so every path is unit-testable.
import { normalizeTrainingOutput, buildTrainingEvidenceCandidates } from "./training-output.js";

// Measured on Preview (2026-12-18): with 5 modules started at once, four model calls each consumed the whole old
// 16 s budget (8 s per call x 2 models) and failed MODEL_TIMEOUT, while the one call that got through took 2.1 s.
// The function limit is 60 s (vercel.json), so the budget below leaves ~10 s for database work and the response.
export const TRAINING_RUN_LIMITS = Object.freeze({ requestTimeoutMs: 12000, totalBudgetMs: 46000, maxAttempts: 3, backoffBaseMs: 1200, minRemainingMs: 6000, maxKnowledgeChars: 16000, maxOutputTokens: 1800 });

const TRANSIENT_MODEL = new Set(["timeout", "busy", "quota", "empty", "error"]);
const CORRECTABLE_OUTPUT = new Set(["TRAINING_OUTPUT_INVALID_JSON", "TRAINING_OUTPUT_TOO_SHORT", "TRAINING_UNKNOWNS_REQUIRED", "TRAINING_NO_VERIFIED_FACTS", "TRAINING_FACT_EVIDENCE_REQUIRED", "TRAINING_SOURCE_QUOTE_NOT_VERIFIED", "TRAINING_CASES_INCOMPLETE"]);

/** Keeps the context small without dropping relevant material: files sharing words with the task come first, total capped. */
export function selectKnowledge(files, { task = "", maxChars = TRAINING_RUN_LIMITS.maxKnowledgeChars } = {}) {
  const words = new Set(String(task).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3));
  const scored = (files || []).map((f, i) => {
    const hay = (String(f.filename || "") + " " + String(f.content || "").slice(0, 4000)).toLowerCase();
    let score = 0; for (const w of words) if (hay.includes(w)) score++;
    return { f, i, score };
  }).sort((a, b) => b.score - a.score || a.i - b.i);
  const picked = []; let used = 0;
  for (const { f } of scored) {
    if (used >= maxChars) break;
    const content = String(f.content || "").slice(0, maxChars - used);
    if (!content) continue;
    picked.push({ filename: f.filename, content }); used += content.length;
  }
  return picked;
}

export function knowledgeBlock(sources) { return sources.map(s => "\n\n--- ملف معرفة: " + s.filename + " ---\n" + s.content).join(""); }

/**
 * @param generate  async (request, options) => {ok, answer, model} | {ok:false, kind}
 * @param buildPrompt (correction:string) => string
 * Returns { ok, output, evidence, model, attempts } or { ok:false, error, attempts }. `attempts` never contains prompts, answers or secrets.
 */
export async function runTrainingGeneration({ generate, buildPrompt, sources, models, requiredCaseIds = [], sleep = ms => new Promise(r => setTimeout(r, ms)), now = Date.now, limits = TRAINING_RUN_LIMITS }) {
  const started = now(), attempts = [];
  const allowedEvidence = buildTrainingEvidenceCandidates(sources);
  const left = () => limits.totalBudgetMs - (now() - started);
  let correction = "", lastError = "MODEL_ERROR", best = null;
  for (let n = 1; n <= limits.maxAttempts; n++) {
    if (n > 1 && left() < limits.minRemainingMs) break;
    const t0 = now();
    // Run exactly one model per outer attempt. Previously the shared Gemini client
    // could spend 20s on model A + 20s on model B inside one attempt, leaving no
    // budget for explicit retries or corrective feedback before Vercel's 60s limit.
    // Rotating the fallback chain here makes each provider call bounded and auditable.
    const selectedModel = models[Math.min(n - 1, Math.max(0, models.length - 1))];
    const gen = await generate({ contents: [{ role: "user", parts: [{ text: [buildPrompt(correction), "مصادر الأدلة المسموح بها (اختر evidenceId فقط، ولا تنسخ أو تخترع quote):", JSON.stringify(allowedEvidence.map(({id,source,quote})=>({id,source,quote}))), "أخرج verifiedFacts بهذا الشكل: [{claim:string,evidence:[{evidenceId:string}]}]. يجب أن يختار كل دليل من القائمة أعلاه، ولا تضع evidence فارغة أو مصدرًا غير موجود."].join("\\n\\n") }] }], generationConfig: { temperature: n === 1 ? 0.1 : 0, maxOutputTokens: limits.maxOutputTokens, responseMimeType: "application/json" } },
      { models: selectedModel ? [selectedModel] : models, attemptsPerModel: 1, requestTimeoutMs: Math.min(limits.requestTimeoutMs, 14000, Math.max(4000, left() - 1500)), totalBudgetMs: Math.max(4000, left()) });
    if (!gen.ok) {
      lastError = "MODEL_" + String(gen.kind).toUpperCase();
      attempts.push({ n, outcome: "model_error", error: lastError, model: selectedModel || undefined, ms: now() - t0 });
      if (!TRANSIENT_MODEL.has(gen.kind)) break;
      // Quota is commonly model-specific: rotate to the next configured model immediately.
      // Busy/timeout conditions receive exponential backoff to avoid amplifying provider load.
      const delay = gen.kind === "quota" ? 0 : Math.round(limits.backoffBaseMs * 2 ** (n - 1));
      if (n < limits.maxAttempts && delay > 0 && left() - delay > limits.minRemainingMs) await sleep(delay);
      continue;
    }
    const norm = normalizeTrainingOutput(gen.answer, sources, { dropUnsupported: true, requiredCaseIds });
    if (!norm.ok) {
      lastError = norm.error;
      attempts.push({ n, outcome: "output_rejected", error: norm.error, model: gen.model || selectedModel, ms: now() - t0, rejected: (norm.rejectedClaims || []).length });
      if (!CORRECTABLE_OUTPUT.has(norm.error)) break;
      correction = "المحاولة السابقة رُفضت بسبب: " + norm.error + (norm.missingCaseIds?.length ? "؛ يجب الإجابة صراحة عن الحالات: " + norm.missingCaseIds.join(", ") : "") + ". أعد الإخراج بـ JSON صالح فقط. لكل fact اختر evidenceId صحيحًا من قائمة الأدلة المسموح بها التي أرسلها النظام؛ لا تكتب quote ولا تخترع source. ضع أي معلومة لا يدعمها أي مقطع في unknowns ولا تضعها في verifiedFacts.";
      continue;
    }
    attempts.push({ n, outcome: norm.rejectedClaims.length ? "accepted_with_rejections" : "accepted", model: gen.model, ms: now() - t0, rejected: norm.rejectedClaims.length });
    if (norm.rejectedClaims.length && n < limits.maxAttempts && left() > limits.minRemainingMs) {
      best = { ...norm, model: gen.model };
      correction = "بعض الوقائع رُفضت لعدم وجود اقتباس حرفي صحيح لها: " + norm.rejectedClaims.map(r => r.claim).join(" | ").slice(0, 600) + ". أعد الإخراج باختيار evidenceId من قائمة الأدلة المسموح بها فقط، أو انقل هذه المعلومات إلى unknowns.";
      continue;
    }
    return { ok: true, output: norm.output, evidence: norm.evidence, model: gen.model, attempts };
  }
  if (best) return { ok: true, output: best.output, evidence: best.evidence, model: best.model, attempts };
  return { ok: false, error: lastError, attempts };
}
