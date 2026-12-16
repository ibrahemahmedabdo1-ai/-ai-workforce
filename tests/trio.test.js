// Group-chat (Sara + Dalia) handler tests. In-memory SQL fake + fake Gemini via global fetch.
// The exact SQL is verified against real PostgreSQL in tests/trio.pg.test.js.
// Run: npm test   (or: node --test tests/trio.test.js - the helper re-launches Node with --experimental-test-module-mocks)
import "./helpers/ensure-module-mocks.js";
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const store = { messages: [] }; let nextId = 1; let calls = []; let fail = {}; let clock = 0;
const fakeSql = async (strings, ...v) => {
  const text = strings.join("?"); calls.push(text);
  if (/WITH ins AS/.test(text)) {
    if (fail.write) throw Object.assign(new Error("insert failed"), { code: "23514" });
    if (fail.duplicateAtWrite) return [];
    const owner = v[0], message = v[1], assistant = v[6]; // params: owner, message, owner, message, window, owner, stored
    const dup = store.messages.some((m) => m.owner === owner && m.role === "user" && m.content === message && clock - m.t < 20);
    if (dup) return [];
    store.messages.push({ id: nextId++, owner, role: "user", content: message, t: clock }, { id: nextId++, owner, role: "assistant", content: assistant, t: clock });
    return [{ id: nextId - 1 }];
  }
  if (/role='user' AND content=/.test(text)) { // duplicate probe
    return store.messages.filter((m) => m.owner === v[0] && m.role === "user" && m.content === v[1] && clock - m.t < 20).slice(-1).map((m) => ({ id: m.id, content: m.content }));
  }
  if (/role='assistant' AND id >/.test(text)) return store.messages.filter((m) => m.owner === v[0] && m.role === "assistant" && m.id > v[1]).slice(0, 1).map((m) => ({ content: m.content }));
  if (/FROM sara_messages WHERE owner_id=/.test(text)) {
    if (fail.read) throw fail.read;
    return store.messages.filter((m) => m.owner === v[0]).slice().reverse().map((m) => ({ role: m.role, content: m.content, created_at: "t" }));
  }
  throw new Error("unexpected query " + text.slice(0, 60));
};
mock.module("@neondatabase/serverless", { namedExports: { neon: () => fakeSql } });
process.env.WORKFORCE_ACCESS_CODE = "test-code"; process.env.DATABASE_URL = "postgres://u:supersecretpw@fake-host/db"; process.env.GEMINI_API_KEY = "AIzaFAKEFAKEFAKEFAKEFAKEFAKEFAKE12";
delete process.env.WORKFORCE_DATABASE_URL;
const { default: handler, diagnose, parsePair } = await import("../server/handlers/trio.js");
const owner = createHash("sha256").update("trio:test-code").digest("hex");

let gem = { status: 200, text: JSON.stringify({ sara: "صباح الخير يا قمر", dalia: "صباحو يا حبيبي" }) }; let sent = []; let logs = [];
globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return { status: gem.status, ok: gem.status === 200, text: async () => JSON.stringify(gem.status === 200 ? { candidates: [{ content: { parts: [{ text: gem.text }] } }] } : { error: { message: "This model is currently experiencing high demand" } }), json: async () => ({}) }; };
mock.method(console, "error", (...a) => logs.push(a.join(" ")));
mock.method(console, "log", () => {});
const call = (body, code = "test-code") => { const res = { statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } }; return handler({ method: "POST", headers: { "x-workforce-access-code": code }, body }, res).then(() => res); };
const reset = () => { store.messages = []; nextId = 1; calls = []; fail = {}; sent = []; logs = []; clock = 0; gem = { status: 200, text: JSON.stringify({ sara: "صباح الخير يا قمر", dalia: "صباحو يا حبيبي" }) }; };

test("chat: both replies come back, user turn + one combined reply are stored under the trio owner", async () => {
  reset(); const r = await call({ action: "chat", message: "صباح الخير يا سارة وداليا" });
  assert.equal(r.statusCode, 200); assert.deepEqual([r.body.sara, r.body.dalia, r.body.persisted], ["صباح الخير يا قمر", "صباحو يا حبيبي", true]);
  assert.deepEqual(store.messages.map((m) => m.role), ["user", "assistant"]);
  assert.ok(store.messages.every((m) => m.owner === owner));
  assert.match(store.messages[1].content, /^سارة: .*\nداليا: /s);
});

test("reload: bootstrap returns the stored conversation", async () => {
  reset(); await call({ action: "chat", message: "أهلا" });
  const b = await call({ action: "bootstrap" }); assert.equal(b.body.messages.length, 2);
});

test("continuity: the second turn sends the first turn to the model", async () => {
  reset(); await call({ action: "chat", message: "اسمي إبراهيم" }); clock += 100;
  await call({ action: "chat", message: "ما اسمي؟" });
  const prompt = sent[1].contents[0].parts[0].text; assert.match(prompt, /اسمي إبراهيم/); assert.match(prompt, /صباح الخير يا قمر/);
  assert.equal(store.messages.length, 4);
});

test("3D world context is passed separately: stored user message is the raw text, no injected prefix", async () => {
  reset(); await call({ action: "chat", context: "world3d", message: "ناقشا المهمة معًا" });
  assert.equal(store.messages[0].content, "ناقشا المهمة معًا"); assert.match(sent[0].contents[0].parts[0].text, /ثلاثي الأبعاد/);
});

test("duplicate submit within the window is answered from storage: no second model call, no second write", async () => {
  reset(); await call({ action: "chat", message: "ردوا عليّ" });
  const again = await call({ action: "chat", message: "ردوا عليّ" });
  assert.equal(again.body.duplicate, true); assert.equal(sent.length, 1); assert.equal(store.messages.length, 2);
  assert.equal(again.body.sara, "صباح الخير يا قمر");
});

test("concurrent duplicate detected at atomic insert is never reported as saved", async () => {
  reset(); fail.duplicateAtWrite = true;
  const r = await call({ action: "chat", message: "سباق إرسال" });
  assert.equal(r.statusCode, 409);
  assert.equal(r.body.error, "DUPLICATE_IGNORED");
  assert.equal(r.body.persisted, false);
  assert.equal(store.messages.length, 0);
});

test("incomplete duplicate turn is not regenerated or falsely reported as persisted", async () => {
  reset();
  store.messages.push({ id: nextId++, owner, role: "user", content: "رسالة معلقة", t: clock });
  const r = await call({ action: "chat", message: "رسالة معلقة" });
  assert.equal(r.statusCode, 409);
  assert.equal(r.body.error, "DUPLICATE_IN_PROGRESS");
  assert.equal(r.body.persisted, false);
  assert.equal(sent.length, 0);
  assert.equal(store.messages.length, 1);
});

test("the same text after the window is a new turn", async () => {
  reset(); await call({ action: "chat", message: "ok" }); clock += 60; await call({ action: "chat", message: "ok" });
  assert.equal(store.messages.length, 4);
});

test("model failure is reported as model_generation, nothing stored, not a database error", async () => {
  reset(); gem = { status: 503, text: "" };
  const r = await call({ action: "chat", message: "مرحبا" });
  assert.equal(r.statusCode, 502); assert.equal(r.body.error, "MODEL_UNAVAILABLE"); assert.equal(r.body.phase, "model_generation");
  assert.equal(r.body.persisted, false); assert.equal(store.messages.length, 0); assert.ok(!/حفظ/.test(r.body.message));
});

test("database READ failure is reported as database_read with the real class, even before calling the model", async () => {
  reset(); fail.read = Object.assign(new Error("fetch failed"), { name: "NeonDbError" });
  const r = await call({ action: "chat", message: "مرحبا" });
  assert.equal(r.statusCode, 503); assert.equal(r.body.error, "DATABASE_UNREACHABLE"); assert.equal(r.body.phase, "database_read");
  assert.equal(sent.length, 0);
  fail.read = Object.assign(new Error("relation missing"), { name: "NeonDbError", code: "42P01" });
  const r2 = await call({ action: "chat", message: "مرحبا" });
  assert.deepEqual([r2.statusCode, r2.body.error, r2.body.diagnostic.code], [500, "DATABASE_READ_FAILED", "42P01"]);
});

test("database WRITE failure still returns both replies and says they were not saved", async () => {
  reset(); fail.write = true;
  const r = await call({ action: "chat", message: "مرحبا" });
  assert.equal(r.statusCode, 200); assert.deepEqual([r.body.persisted, r.body.warning], [false, "SAVE_FAILED"]);
  assert.ok(r.body.sara && r.body.dalia); assert.match(r.body.message, /حفظ/);
  assert.ok(logs.some((l) => l.includes('"phase":"database_write"')));
});

test("one missing reply is kept instead of discarding the turn", async () => {
  reset(); gem.text = JSON.stringify({ sara: "أنا هنا" });
  const r = await call({ action: "chat", message: "مرحبا" });
  assert.equal(r.statusCode, 200); assert.equal(r.body.partial, true); assert.equal(r.body.sara, "أنا هنا"); assert.match(r.body.dalia, /لم يصل رد داليا/);
  assert.equal(store.messages.length, 2);
});

test("unparseable model output -> INVALID_MODEL_RESPONSE in model_generation, nothing stored", async () => {
  reset(); gem.text = "هذا ليس JSON";
  const r = await call({ action: "chat", message: "مرحبا" });
  assert.deepEqual([r.statusCode, r.body.error, r.body.phase], [502, "INVALID_MODEL_RESPONSE", "model_generation"]); assert.equal(store.messages.length, 0);
});

test("fenced JSON and prose-wrapped JSON are accepted", () => {
  assert.deepEqual(parsePair('```json\n{"sara":"أ","dalia":"ب"}\n```'), { sara: "أ", dalia: "ب" });
  assert.deepEqual(parsePair('تفضل: {"sara":"أ","dalia":"ب"} شكرًا'), { sara: "أ", dalia: "ب" });
  assert.deepEqual(parsePair(""), { sara: "", dalia: "" });
});

test("diagnostics never contain connection strings, passwords or API keys", () => {
  const d = diagnose(Object.assign(new Error("connect failed postgres://u:supersecretpw@fake-host/db key=AIzaFAKEFAKEFAKEFAKEFAKEFAKEFAKE12 password=hunter2"), { name: "NeonDbError" }));
  const text = JSON.stringify(d); assert.ok(!/supersecretpw|hunter2|AIzaFAKE|postgres:\/\//.test(text), text); assert.equal(d.transport, true);
  assert.equal(diagnose({ code: "23505", message: "x" }).transport, false);
});

test("logs from a failing request contain no secrets", async () => {
  reset(); fail.read = Object.assign(new Error("bad url postgres://u:supersecretpw@fake-host/db"), { name: "NeonDbError" });
  const r = await call({ action: "chat", message: "x" });
  assert.ok(!/supersecretpw|AIzaFAKE|test-code/.test(JSON.stringify(r.body) + logs.join("\n")));
});

test("auth: wrong code -> 401 and no query is made", async () => {
  reset(); assert.equal((await call({ action: "chat", message: "x" }, "nope")).statusCode, 401); assert.equal(calls.length, 0);
});
