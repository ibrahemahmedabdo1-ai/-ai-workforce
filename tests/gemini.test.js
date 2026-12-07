import test from "node:test";
import assert from "node:assert/strict";
import { generate, modelChain, USER_MESSAGES } from "../api/_lib/gemini.js";

const ok = (text) => ({ status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) });
const err = (status, message) => ({ status, text: async () => JSON.stringify({ error: { message } }) });
const noSleep = { sleepImpl: async () => {}, baseDelayMs: 1 };
const seq = (...steps) => { const calls = []; const f = async (url) => { calls.push(decodeURIComponent(url.match(/models\/([^:]+):/)[1])); const s = steps.shift(); if (s instanceof Error) throw s; return s; }; f.calls = calls; return f; };
const req = { contents: [{ role: "user", parts: [{ text: "hi" }] }] };

test("succeeds first try", async () => {
  const f = seq(ok("مرحبا"));
  const r = await generate(req, { apiKey: "k", fetchImpl: f, ...noSleep });
  assert.equal(r.ok, true); assert.equal(r.answer, "مرحبا"); assert.equal(f.calls.length, 1);
});
test("retries 503 'high demand' on same model then succeeds", async () => {
  const f = seq(err(503, "This model is currently experiencing high demand."), ok("تمام"));
  const r = await generate(req, { apiKey: "k", fetchImpl: f, models: ["a", "b"], ...noSleep });
  assert.equal(r.ok, true); assert.deepEqual(f.calls, ["a", "a"]); assert.equal(r.model, "a");
});
test("falls back to next model after exhausting retries", async () => {
  const f = seq(err(503, "high demand"), err(503, "high demand"), ok("من البديل"));
  const r = await generate(req, { apiKey: "k", fetchImpl: f, models: ["a", "b"], ...noSleep });
  assert.equal(r.ok, true); assert.equal(r.model, "b"); assert.equal(r.fellBack, true);
});
test("429 per-day quota skips straight to the next model", async () => {
  const f = seq(err(429, "You exceeded your current quota per day"), ok("ok"));
  const r = await generate(req, { apiKey: "k", fetchImpl: f, models: ["a", "b"], ...noSleep });
  assert.equal(r.ok, true); assert.deepEqual(f.calls, ["a", "b"]);
});
test("404 unknown model is not retried; next model is used", async () => {
  const f = seq(err(404, "model not found"), ok("ok"));
  const r = await generate(req, { apiKey: "k", fetchImpl: f, models: ["bad", "good"], ...noSleep });
  assert.equal(r.ok, true); assert.deepEqual(f.calls, ["bad", "good"]);
});
test("network error is retried; timeout is NOT retried on the same model", async () => {
  const f1 = seq(new Error("ECONNRESET"), ok("ok"));
  const r1 = await generate(req, { apiKey: "k", fetchImpl: f1, models: ["a"], ...noSleep });
  assert.equal(r1.ok, true); assert.equal(f1.calls.length, 2);
  const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
  const f2 = seq(abort, ok("fallback"));
  const r2 = await generate(req, { apiKey: "k", fetchImpl: f2, models: ["slow", "other"], ...noSleep });
  assert.equal(r2.ok, true); assert.deepEqual(f2.calls, ["slow", "other"]);
});
test("slow-but-successful response within the per-attempt limit is accepted", async () => {
  const slow = async () => { await new Promise((r) => setTimeout(r, 120)); return ok("بطيء لكن سليم"); };
  const r = await generate(req, { apiKey: "k", fetchImpl: slow, models: ["a"], requestTimeoutMs: 2000, ...noSleep });
  assert.equal(r.ok, true);
});
test("onAttempt reports latency and never the key or body", async () => {
  const seen = [];
  await generate(req, { apiKey: "SECRET", fetchImpl: async () => ok("x"), models: ["a"], onAttempt: (a) => seen.push(a), ...noSleep });
  assert.equal(typeof seen[0].ms, "number"); assert.ok(!JSON.stringify(seen).includes("SECRET"));
});
test("all models fail: Arabic message, no raw provider text, no key leak", async () => {
  const raw = "This model is currently experiencing high demand. Spikes in demand are usually temporary.";
  const f = async () => err(503, raw);
  const r = await generate(req, { apiKey: "SECRET-KEY-123", fetchImpl: f, models: ["a", "b"], ...noSleep });
  assert.equal(r.ok, false); assert.equal(r.kind, "busy"); assert.equal(r.userMessage, USER_MESSAGES.busy);
  assert.ok(!JSON.stringify(r).includes("high demand")); assert.ok(!JSON.stringify(r).includes("SECRET-KEY-123"));
  assert.match(r.userMessage, /[؀-ۿ]/);
});
test("empty answer falls through to next model, then reports empty", async () => {
  const empty = { status: 200, text: async () => JSON.stringify({ candidates: [] }) };
  const r1 = await generate(req, { apiKey: "k", fetchImpl: seq(empty, ok("ok")), models: ["a", "b"], ...noSleep });
  assert.equal(r1.ok, true); assert.equal(r1.model, "b");
  const r2 = await generate(req, { apiKey: "k", fetchImpl: async () => empty, models: ["a"], ...noSleep });
  assert.equal(r2.ok, false); assert.equal(r2.kind, "empty");
});
test("missing key returns config kind without calling the network", async () => {
  let called = false;
  const r = await generate(req, { apiKey: "", fetchImpl: async () => { called = true; }, ...noSleep });
  assert.equal(r.ok, false); assert.equal(r.kind, "config"); assert.equal(called, false);
});
test("API key is sent in a header, never in the URL", async () => {
  let seen;
  await generate(req, { apiKey: "K", models: ["a"], ...noSleep, fetchImpl: async (url, init) => { seen = { url, init }; return ok("x"); } });
  assert.ok(!seen.url.includes("key=")); assert.equal(seen.init.headers["x-goog-api-key"], "K");
});
test("modelChain: primary first, de-duplicated, env-overridable", () => {
  assert.deepEqual(modelChain({ GEMINI_MODEL: "x", GEMINI_FALLBACK_MODELS: "x, y" }), ["x", "y"]);
  assert.ok(modelChain({}).length >= 2);
});
