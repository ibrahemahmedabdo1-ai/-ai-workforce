import test from "node:test";
import assert from "node:assert/strict";
import { runTrainingGeneration, selectKnowledge, knowledgeBlock, TRAINING_RUN_LIMITS } from "../api/_lib/training-run.js";
import { normalizeTrainingOutput } from "../api/_lib/training-output.js";

const FILE = "OTPProvider_Support_Playbook.md";
const TEXT = "Accepted status alone does not prove delivery; a verified delivery receipt is required. Top-ups are credited manually after an administrator verifies the payment.";
const sources = [{ filename: FILE, content: TEXT }];
const Q1 = "a verified delivery receipt is required", Q1L = "Accepted status alone does not prove delivery";
const ANSWER = "الحالة Accepted وحدها لا تثبت التسليم، ويلزم إيصال تسليم موثوق قبل تأكيد أي طلب للعميل؛ ولا أملك بيانات حية.";
const good = (facts) => JSON.stringify({ answer: ANSWER, verifiedFacts: facts, unknowns: ["الحالة الحالية لطلب العميل غير معروفة"] });
const goodFact = { claim: "Accepted لا يعني Delivered", evidence: [{ source: FILE, quote: Q1L }] };
const clock = () => { let t = 0; return { now: () => t, sleep: async (ms) => { t += ms; }, tick: (ms) => { t += ms; } }; };
const run = (gens, extra = {}) => { const c = clock(); let i = 0; const prompts = [], delays = [];
  const generate = async (req, opts) => { prompts.push(req.contents[0].parts[0].text); c.tick(extra.ms ?? 1000); const g = gens[Math.min(i++, gens.length - 1)]; return typeof g === "function" ? g(opts) : g; };
  return runTrainingGeneration({ generate, buildPrompt: (corr) => "PROMPT" + (corr ? "|" + corr : ""), sources, models: ["m1", "m2"], now: c.now, sleep: async (ms) => { delays.push(ms); await c.sleep(ms); }, ...extra }).then((r) => ({ ...r, prompts, delays, calls: i })); };

test("1. successful Gemini call yields a verified, analysis-only output with source-backed evidence", async () => {
  const r = await run([{ ok: true, answer: good([goodFact]), model: "m1" }]);
  assert.equal(r.ok, true); assert.equal(r.calls, 1); assert.equal(r.output.execution, "analysis_only"); assert.equal(r.output.liveOtpProviderDataConnected, false);
  assert.deepEqual(r.evidence, [{ type: "knowledge_file_quote", source: FILE, quote: Q1L }]);
  assert.equal(r.attempts[0].outcome, "accepted");
});
test("2. a model timeout is never a success: the run fails with MODEL_TIMEOUT and every attempt is recorded", async () => {
  const r = await run([{ ok: false, kind: "timeout" }]);
  assert.equal(r.ok, false); assert.equal(r.error, "MODEL_TIMEOUT"); assert.equal(r.output, undefined);
  assert.equal(r.attempts.length, TRAINING_RUN_LIMITS.maxAttempts); assert.ok(r.attempts.every((a) => a.outcome === "model_error" && a.error === "MODEL_TIMEOUT"));
});
test("3. transient failures retry with exponential backoff, then succeed; non-transient failures do not retry", async () => {
  const r = await run([{ ok: false, kind: "busy" }, { ok: false, kind: "timeout" }, { ok: true, answer: good([goodFact]), model: "m2" }]);
  assert.equal(r.ok, true); assert.equal(r.calls, 3); assert.deepEqual(r.delays, [1200, 2400]); assert.deepEqual(r.attempts.map((a) => a.outcome), ["model_error", "model_error", "accepted"]);
  const cfg = await run([{ ok: false, kind: "config" }]);
  assert.equal(cfg.ok, false); assert.equal(cfg.calls, 1); assert.equal(cfg.error, "MODEL_CONFIG"); assert.deepEqual(cfg.delays, []);
});
test("3b. retries stop when the remaining budget is too small (never exceed the function limit)", async () => {
  const r = await run([{ ok: false, kind: "timeout" }], { ms: 21000 });
  assert.equal(r.ok, false); assert.ok(r.calls < TRAINING_RUN_LIMITS.maxAttempts, "calls=" + r.calls);
});
test("3c. per-call timeout and budget handed to the model respect the limits", async () => {
  const seen = []; await run([(o) => { seen.push(o); return { ok: true, answer: good([goodFact]), model: "m1" }; }]);
  assert.ok(seen[0].requestTimeoutMs <= TRAINING_RUN_LIMITS.requestTimeoutMs && seen[0].requestTimeoutMs >= 11000); assert.ok(seen[0].totalBudgetMs <= TRAINING_RUN_LIMITS.totalBudgetMs); assert.ok(TRAINING_RUN_LIMITS.totalBudgetMs < 60000 - 8000);
});

test("3d. fallback models are called one at a time and each timeout is bounded", async () => {
  const seen = [];
  const r = await run([
    (opts) => { seen.push(opts); return { ok: false, kind: "timeout" }; },
    (opts) => { seen.push(opts); return { ok: false, kind: "busy" }; },
    (opts) => { seen.push(opts); return { ok: true, answer: good([goodFact]), model: "m2" }; }
  ]);
  assert.equal(r.ok, true);
  assert.deepEqual(seen.map(x => x.models), [["m1"], ["m2"], ["m2"]]);
  assert.ok(seen.every(x => x.requestTimeoutMs <= 14000 && x.totalBudgetMs <= TRAINING_RUN_LIMITS.totalBudgetMs));
  assert.deepEqual(r.attempts.map(x => x.model), ["m1", "m2", "m2"]);
});
test("3e. quota rotates immediately to the next model without waiting or retrying the same model", async () => {
  const r = await run([{ ok: false, kind: "quota" }, { ok: false, kind: "timeout" }, { ok: true, answer: good([goodFact]), model: "m2" }]);
  assert.equal(r.ok, true);
  assert.equal(r.calls, 3);
  assert.deepEqual(r.delays, [2400]);
  assert.deepEqual(r.attempts.map(x => x.model), ["m1", "m2", "m2"]);
});
test("4. the same quote used twice produces ONE evidence artifact (no duplicate evidence)", async () => {
  const r = await run([{ ok: true, answer: good([goodFact, { claim: "Accepted غير كافٍ للتأكيد", evidence: [{ source: FILE, quote: Q1L }] }]), model: "m1" }]);
  assert.equal(r.output.verifiedFacts.length, 2); assert.equal(r.evidence.length, 1);
});
test("5. TRAINING_FACT_EVIDENCE_REQUIRED stays strict by default; the run corrects it by retrying with feedback", async () => {
  const raw = good([{ claim: "Accepted لا يعني Delivered", evidence: [] }]);
  assert.equal(normalizeTrainingOutput(raw, sources).error, "TRAINING_FACT_EVIDENCE_REQUIRED");
  const r = await run([{ ok: true, answer: raw, model: "m1" }, { ok: true, answer: good([goodFact]), model: "m1" }]);
  assert.equal(r.ok, true); assert.equal(r.calls, 2); assert.match(r.prompts[1], /TRAINING_FACT_EVIDENCE_REQUIRED/); assert.equal(r.attempts[0].outcome, "output_rejected");
});
test("5b. if no attempt ever yields a verified fact the run FAILS with the evidence error (never completed)", async () => {
  const r = await run([{ ok: true, answer: good([{ claim: "ادعاء بلا اقتباس", evidence: [] }]), model: "m1" }]);
  assert.equal(r.ok, false); assert.equal(r.error, "TRAINING_FACT_EVIDENCE_REQUIRED"); assert.equal(r.calls, 3);
});
test("6. a quote that is not in the source file is rejected (altered, invented, or too short)", async () => {
  for (const quote of ["Delivery is always instant and guaranteed for every customer.", "accepted status alone does not prove delivery", "Accepted status"]) {
    const raw = good([{ claim: "ادعاء بلا سند", evidence: [{ source: FILE, quote }] }]);
    assert.equal(normalizeTrainingOutput(raw, sources).error, "TRAINING_SOURCE_QUOTE_NOT_VERIFIED", quote);
    assert.equal(normalizeTrainingOutput(raw, sources, { dropUnsupported: true }).ok, false, quote);
  }
});
test("7. a file from another company/project is unusable: quotes citing a file that was not supplied are rejected", async () => {
  const other = [{ filename: "OtherCompany_Pricing.md", content: "Our premium plan costs 99 dollars per month for every tenant." }];
  const raw = good([{ claim: "السعر 99 دولارًا", evidence: [{ source: "OtherCompany_Pricing.md", quote: "Our premium plan costs 99 dollars per month" }] }]);
  assert.equal(normalizeTrainingOutput(raw, sources).error, "TRAINING_SOURCE_QUOTE_NOT_VERIFIED");
  assert.equal(normalizeTrainingOutput(raw, sources, { dropUnsupported: true }).ok, false);
  assert.equal(normalizeTrainingOutput(raw, other).ok, true, "control: the same quote is valid only against its own file");
});
test("8. undocumented claims are removed from verified facts and reported; they never become evidence", async () => {
  const bad = { claim: "الاسترداد خلال 7 أيام", evidence: [{ source: FILE, quote: "Refunds are always processed within seven days." }] };
  const n = normalizeTrainingOutput(good([goodFact, bad]), sources, { dropUnsupported: true });
  assert.equal(n.ok, true); assert.equal(n.output.verifiedFacts.length, 1); assert.equal(n.output.rejectedClaims.length, 1); assert.equal(n.evidence.length, 1);
  assert.ok(!JSON.stringify(n.evidence).includes("seven days"));
  const r = await run([{ ok: true, answer: good([goodFact, bad]), model: "m1" }, { ok: true, answer: good([goodFact, bad]), model: "m1" }, { ok: true, answer: good([goodFact, bad]), model: "m1" }]);
  assert.equal(r.ok, true); assert.equal(r.output.verifiedFacts.length, 1); assert.equal(r.output.rejectedClaims.length, 1); assert.equal(r.attempts.at(-1).outcome, "accepted_with_rejections");
});
test("secrets in the answer or quote are never accepted and are not retried blindly", async () => {
  const raw = JSON.stringify({ answer: ANSWER + " password: hunter2", verifiedFacts: [goodFact], unknowns: [] });
  const r = await run([{ ok: true, answer: raw, model: "m1" }]);
  assert.equal(r.ok, false); assert.equal(r.error, "TRAINING_SENSITIVE_OUTPUT"); assert.equal(r.calls, 1);
});
test("attempt records contain no prompts, answers or quotes", async () => {
  const r = await run([{ ok: true, answer: good([goodFact]), model: "m1" }]);
  const j = JSON.stringify(r.attempts); assert.ok(!j.includes(ANSWER) && !j.includes(Q1L) && !j.includes("PROMPT"));
});
test("selectKnowledge caps context, keeps the relevant file first and returns only supplied files", () => {
  const files = [{ filename: "unrelated.md", content: "x".repeat(20000) }, { filename: "delivery-policy.md", content: "delivery receipt policy for accepted requests" }];
  const picked = selectKnowledge(files, { task: "سياسات delivery receipt", maxChars: 16000 });
  assert.equal(picked[0].filename, "delivery-policy.md"); assert.ok(picked.reduce((n, f) => n + f.content.length, 0) <= 16000);
  assert.ok(picked.every((p) => files.some((f) => f.filename === p.filename)));
  assert.match(knowledgeBlock(picked), /ملف معرفة: delivery-policy\.md/);
});
