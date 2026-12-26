// Dalia handler tests: fake DB (in-memory, keyed by owner_id) + fake Gemini via global fetch.
// Run with: node --experimental-test-module-mocks --test tests/dalia.test.js
import "./helpers/ensure-module-mocks.js";
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const store = { messages: [], memory: [] }; let calls = []; let failInsert = false;
const fakeSql = async (strings, ...v) => {
  const text = strings.join("?"); calls.push({ text, v });
  if (/INSERT INTO sara_messages/.test(text)) {
    if (failInsert) throw Object.assign(new Error("boom"), { code: "XX000" });
    store.messages.push({ owner: v[0], role: "user", content: v[1] }, { owner: v[2], role: "assistant", content: v[3] }); return [];
  }
  if (/INSERT INTO sara_memory/.test(text)) { const r = { id: store.memory.length + 1, owner: v[0], category: v[1], content: v[2], created_at: "now" }; store.memory.push(r); return [r]; }
  if (/FROM sara_messages WHERE owner_id=/.test(text)) return store.messages.filter((m) => m.owner === v[0]).slice().reverse();
  if (/FROM sara_memory WHERE owner_id=/.test(text)) return store.memory.filter((m) => m.owner === v[0]).slice().reverse();
  throw new Error("unexpected query " + text.slice(0, 60));
};
mock.module("@neondatabase/serverless", { namedExports: { neon: () => fakeSql } });
process.env.WORKFORCE_ACCESS_CODE = "test-code"; process.env.DATABASE_URL = "postgres://fake/fake"; process.env.GEMINI_API_KEY = "fake-key-for-test";
const { default: handler, ownerFor } = await import("../server/handlers/dalia.js");

let gemini = { status: 200, text: JSON.stringify({ reply: "أهلاً يا صاحبي!", memory: null }) }; let sentBodies = [];
globalThis.fetch = async (url, init) => { sentBodies.push(JSON.parse(init.body)); return { status: gemini.status, text: async () => JSON.stringify(gemini.status === 200 ? { candidates: [{ content: { parts: [{ text: gemini.text }] } }] } : { error: { message: "busy" } }) }; };

const call = (body, { code = "test-code", method = "POST" } = {}) => {
  const res = { statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
  return handler({ method, headers: { "x-workforce-access-code": code }, body }, res).then(() => res);
};
const reset = () => { store.messages = []; store.memory = []; calls = []; sentBodies = []; failInsert = false; gemini = { status: 200, text: JSON.stringify({ reply: "أهلاً يا صاحبي!", memory: null }) }; };
const saraOwner = createHash("sha256").update("test-code").digest("hex");

test("owner id is namespaced and differs from Sara's owner id", () => {
  assert.notEqual(ownerFor("test-code"), saraOwner); assert.match(ownerFor("test-code"), /^[0-9a-f]{64}$/);
});
test("wrong or missing access code -> 401, nothing touched", async () => {
  reset(); assert.equal((await call({ action: "bootstrap" }, { code: "nope" })).statusCode, 401);
  assert.equal((await call({ action: "bootstrap" }, { code: "" })).statusCode, 401); assert.equal(calls.length, 0);
});
test("only POST is allowed", async () => { reset(); assert.equal((await call({}, { method: "GET" })).statusCode, 405); });
test("chat: replies in persona, saves both messages under Dalia's owner only", async () => {
  reset(); const r = await call({ action: "chat", message: "إزيك يا داليا" });
  assert.equal(r.statusCode, 200); assert.equal(r.body.answer, "أهلاً يا صاحبي!");
  assert.equal(store.messages.length, 2); assert.ok(store.messages.every((m) => m.owner === ownerFor("test-code")));
  assert.ok(!store.messages.some((m) => m.owner === saraOwner), "must never write under Sara's owner");
  const sys = sentBodies[0].systemInstruction?.parts?.[0]?.text || JSON.stringify(sentBodies[0]);
  assert.match(sys, /داليا/); assert.match(sys, /المصرية/); assert.doesNotMatch(sys, /wf_|company|الشركات المصرح/i);
});
test("Dalia cannot see Sara's history or memory (separate owner)", async () => {
  reset(); store.messages.push({ owner: saraOwner, role: "user", content: "سر خاص بسارة" }); store.memory.push({ owner: saraOwner, category: "معلومة", content: "ذاكرة سارة السرية" });
  await call({ action: "chat", message: "مرحبا" });
  const sent = JSON.stringify(sentBodies[0]); assert.ok(!sent.includes("سر خاص بسارة") && !sent.includes("ذاكرة سارة السرية"));
  const b = await call({ action: "bootstrap" }); assert.equal(b.body.messages.length, 2); assert.equal(b.body.memory.length, 0);
});
test("Dalia's memory/instructions reach the prompt, and are invisible to Sara's owner", async () => {
  reset(); await call({ action: "memory.add", category: "تعليمات داليا", content: "نادِني يا كبير" });
  assert.equal(store.memory[0].owner, ownerFor("test-code")); assert.notEqual(store.memory[0].owner, saraOwner);
  await call({ action: "chat", message: "hi" }); assert.ok(JSON.stringify(sentBodies[0]).includes("نادِني يا كبير"));
});
test("memory proposal is only returned, never saved without the user's explicit approval", async () => {
  reset(); gemini.text = JSON.stringify({ reply: "تمام هفتكر", memory: { category: "تفضيل", content: "بيحب القهوة" } });
  const r = await call({ action: "chat", message: "افتكر إني بحب القهوة" });
  assert.deepEqual(r.body.memoryProposal, { category: "تفضيل", content: "بيحب القهوة" }); assert.equal(store.memory.length, 0);
});
test("model failure: Arabic message, nothing saved, retryable", async () => {
  reset(); gemini = { status: 503, text: "" };
  const r = await call({ action: "chat", message: "hi" }); assert.equal(r.statusCode, 502); assert.equal(r.body.error, "MODEL_UNAVAILABLE");
  assert.equal(store.messages.length, 0); assert.ok(!/سارة/.test(r.body.message));
});
test("storage failure on save -> 500 without leaking internals", async () => {
  reset(); failInsert = true; const r = await call({ action: "chat", message: "hi" });
  assert.equal(r.statusCode, 500); assert.equal(r.body.error, "DALIA_STORAGE_ERROR"); assert.ok(!JSON.stringify(r.body).includes("boom"));
});
test("lone surrogate / NUL in input never reaches the database", async () => {
  reset(); await call({ action: "chat", message: "اهلا \ud83d \u0000 تمام" });
  const saved = store.messages[0].content; assert.ok(!saved.includes("\u0000")); assert.ok(saved.isWellFormed());
});
test("empty message and unknown action are rejected; dalia exposes no action execution", async () => {
  reset(); assert.equal((await call({ action: "chat", message: "   " })).statusCode, 400);
  for (const a of ["task.create", "approval.execute", "company.list", "execute"]) assert.equal((await call({ action: a })).statusCode, 400);
});
