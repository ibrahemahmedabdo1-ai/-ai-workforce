// Shared Gemini client: per-model retry with exponential backoff + jitter,
// automatic fallback to other models, hard timeouts and a total time budget.
// Never returns raw provider error text to callers (it can be technical/English
// and may echo request details); use `userMessage` for display and `kind` for logic.

import { measure } from "./timing-core.js";
export const DEFAULT_PRIMARY_MODEL = "gemini-3.8-flash";
// Current free-tier models; older 2.5/2.0 IDs have passed their retirement dates.
// Override with GEMINI_FALLBACK_MODELS (comma separated).
export const DEFAULT_FALLBACK_MODELS = ["gemini-3.6-flash", "gemini-3.5-flash-lite"];

const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const BUSY_TEXT = /high demand|overloaded|temporarily unavailable|try again later|resource.?exhausted|unavailable/i;
const QUOTA_TEXT = /quota|rate.?limit|resource.?exhausted/i;

export const USER_MESSAGES = {
  busy: "النموذج عليه ضغط عالٍ حاليًا ولم أتمكن من الرد. إذا لم تظهر رسالتك في سجل المحادثة فأعد إرسالها بعد دقيقة. المهام والمواعيد والذاكرة تعمل بشكل طبيعي.",
  quota: "تم الوصول إلى حد الاستخدام المجاني للنموذج مؤقتًا. حاول لاحقًا، وباقي أقسام سارة (المهام والمواعيد والذاكرة) تعمل بشكل طبيعي.",
  timeout: "تأخر الرد من النموذج أكثر من المعتاد. لم يصل رد مؤكد؛ راجع سجل المحادثة، وأعد إرسال الرسالة إذا لم تظهر فيه.",
  empty: "لم يُنتج النموذج ردًا هذه المرة. أعد صياغة الرسالة أو حاول مرة أخرى.",
  config: "خدمة الذكاء الاصطناعي غير مُعدّة على الخادم. باقي أقسام سارة تعمل بشكل طبيعي.",
  error: "تعذر الحصول على رد من النموذج حاليًا. أعد المحاولة بعد قليل؛ بياناتك لم تتأثر."
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function modelChain(env = process.env) {
  const primary = String(env.GEMINI_MODEL || DEFAULT_PRIMARY_MODEL).trim();
  const extra = env.GEMINI_FALLBACK_MODELS
    ? String(env.GEMINI_FALLBACK_MODELS).split(",").map((s) => s.trim()).filter(Boolean)
    : DEFAULT_FALLBACK_MODELS;
  return [...new Set([primary, ...extra])];
}

export function classify(status, bodyText) {
  const text = String(bodyText || "");
  if (status === 429) return QUOTA_TEXT.test(text) && /quota|per day|daily/i.test(text) ? "quota" : "busy";
  if (status === 503 || status === 500 || status === 502 || status === 504 || BUSY_TEXT.test(text)) return "busy";
  if (status === 408) return "timeout";
  return "error";
}

function extractAnswer(data) {
  return (data?.candidates || [])
    .flatMap((c) => c.content?.parts || [])
    .map((p) => p.text || "")
    .join("\n")
    .trim();
}

/**
 * generate({ system, contents, generationConfig }, options)
 * options: apiKey, fetchImpl, sleepImpl, models, attemptsPerModel (3), baseDelayMs (600),
 *          requestTimeoutMs (7000), totalBudgetMs (24000), onAttempt(info)
 * Returns { ok:true, answer, model, attempts } or { ok:false, kind, userMessage, attempts, retryable }
 */
export function generate(request, options = {}) {
  return measure("model", () => generateUntimed(request, options));
}

async function generateUntimed(request, options = {}) {
  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
  if (!apiKey) return { ok: false, kind: "config", userMessage: USER_MESSAGES.config, attempts: 0, retryable: false };
  const doFetch = options.fetchImpl || fetch;
  const wait = options.sleepImpl || sleep;
  const models = options.models || modelChain();
  const perModel = options.attemptsPerModel ?? 2; // only fast, transient failures (429/5xx) are retried on the same model
  const base = options.baseDelayMs ?? 400;
  const reqTimeout = options.requestTimeoutMs ?? 20000; // per attempt; must exceed real model latency
  const budget = options.totalBudgetMs ?? 42000; // must stay below the function maxDuration (60s in vercel.json)
  const started = Date.now();
  const left = () => budget - (Date.now() - started);
  let attempts = 0;
  let lastKind = "error";

  for (const model of models) {
    for (let i = 0; i < perModel; i++) {
      if (left() < 1500) return fail(lastKind, attempts);
      attempts++;
      let status = 0, bodyText = "", data = null, networkKind = null;
      const t0 = Date.now();
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), Math.min(reqTimeout, Math.max(1000, left() - 500)));
        try {
          const res = await doFetch(
            "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent",
            {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
              body: JSON.stringify(buildBody(request)),
              signal: controller.signal
            }
          );
          status = res.status;
          bodyText = await res.text();
          try { data = JSON.parse(bodyText); } catch { data = null; }
        } finally { clearTimeout(timer); }
      } catch (e) {
        networkKind = e && e.name === "AbortError" ? "timeout" : "busy";
      }

      if (!networkKind && status >= 200 && status < 300) {
        const answer = extractAnswer(data);
        if (answer) {
          options.onAttempt?.({ model, attempt: i + 1, outcome: "ok", ms: Date.now() - t0 });
          return { ok: true, answer, model, attempts, fellBack: model !== models[0] };
        }
        lastKind = "empty";
        options.onAttempt?.({ model, attempt: i + 1, outcome: "empty", ms: Date.now() - t0 });
        break; // empty answer: try next model, retrying same prompt is rarely useful
      }

      const errText = data?.error?.message || bodyText;
      const kind = networkKind || classify(status, errText);
      lastKind = kind === "busy" || kind === "quota" || kind === "timeout" ? kind : lastKind === "busy" ? "busy" : kind;
      // Log only status/kind (never bodies or keys).
      options.onAttempt?.({ model, attempt: i + 1, outcome: kind, status, ms: Date.now() - t0 });

      const retryable = networkKind || RETRYABLE_STATUS.has(status) || BUSY_TEXT.test(String(errText));
      // A timeout means the model is slow, not flaky: repeating the same request with the same limit just burns the budget.
      if (networkKind === "timeout") break;
      if (!retryable) break; // 400/401/403/404 etc: this model is unusable, move to next model
      if (kind === "quota" && i === 0) break; // daily quota on this model: next model instead of hammering it
      if (i < perModel - 1) {
        const delay = Math.round(base * 2 ** i + Math.random() * base * 0.5);
        if (left() - delay < 1500) break;
        await wait(delay);
      }
    }
  }
  return fail(lastKind, attempts);

  function fail(kind, n) {
    const k = USER_MESSAGES[kind] ? kind : "error";
    return { ok: false, kind: k, userMessage: USER_MESSAGES[k], attempts: n, retryable: k !== "config" };
  }
}

function buildBody({ system, contents, generationConfig }) {
  const body = { contents, generationConfig: generationConfig || { temperature: 0.5, maxOutputTokens: 1800 } };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  return body;
}
