import "./helpers/ensure-module-mocks.js";
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { looksLikeSecret } from "../api/_lib/secret-guard.js";

const mem = []; const sent = [];
const fakeSql = async (strings, ...v) => { const t = strings.join("?");
  if (/INSERT INTO sara_memory/.test(t)) { const r = { id: mem.length + 1, owner: v[0], category: v[1], content: v[2], created_at: "now" }; mem.push(r); return [r]; }
  if (/FROM sara_memory WHERE owner_id=/.test(t)) return mem.filter(m => m.owner === v[0]).slice().reverse();
  if (/INSERT INTO sara_messages/.test(t)) return [];
  return []; };
mock.module("@neondatabase/serverless", { namedExports: { neon: () => fakeSql } });
process.env.DATABASE_URL = "postgres://fake/fake"; process.env.GEMINI_API_KEY = "fake"; process.env.WORKFORCE_ACCESS_CODE = "code-one";
globalThis.fetch = async (u, init) => { sent.push(init.body); return { status: 200, ok: true, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: "تمام", memory: null }) }] } }] }) }; };
const { default: sara } = await import("../server/handlers/sara.js");
const { default: dalia } = await import("../server/handlers/dalia.js");
const call = (h, body, code = "code-one") => { const res = { statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
  return h({ method: "POST", headers: { "x-workforce-access-code": code }, body }, res).then(() => res); };
mock.method(console, "error", () => {});

test("secret detector: catches credential shapes, ignores ordinary text", () => {
  for (const s of ["password: Hunter2xyz", "my api_key = abcDEF123456", "AIzaSyA1234567890abcdefghijklmnop", "sk-abcdefghijklmnopqrstuvwx", "postgres://user:pa55@host/db", "كلمة المرور: abc12345", "4111 1111 1111 1111", "-----BEGIN PRIVATE KEY-----"])
    assert.equal(looksLikeSecret(s), true, s);
  for (const s of ["أحب القهوة بدون سكر", "موعد الطبيب يوم الخميس الساعة 5", "I forgot my password yesterday and reset it", "order 1234 5678", "رقم الطلب 123456"]) assert.equal(looksLikeSecret(s), false, s);
});
test("Sara memory: add -> bootstrap returns it; another owner never sees it", async () => {
  const a = await call(sara, { action: "memory.add", content: "أفضّل الاجتماعات صباحًا", category: "تفضيل" });
  assert.equal(a.statusCode, 201); assert.equal(a.body.memory.content, "أفضّل الاجتماعات صباحًا");
  process.env.WORKFORCE_ACCESS_CODE = "code-two";
  const other = await call(sara, { action: "bootstrap" }, "code-two"); assert.deepEqual(other.body.memory, []);
  process.env.WORKFORCE_ACCESS_CODE = "code-one";
  assert.equal((await call(sara, { action: "bootstrap" })).body.memory.length, 1);
});
test("Sara memory: validation, size cap, category cap, auth", async () => {
  assert.equal((await call(sara, { action: "memory.add", content: "   " })).statusCode, 400);
  assert.equal((await call(sara, { action: "memory.add", content: "x".repeat(2001) })).statusCode, 400);
  assert.equal((await call(sara, { action: "memory.add", content: "ok", category: "c".repeat(100) })).body.memory.category.length, 60);
  assert.equal((await call(sara, { action: "memory.add", content: "ok" }, "wrong")).statusCode, 401);
});
test("Sara and Dalia refuse to store credentials in memory (nothing is written)", async () => {
  const before = mem.length;
  const s = await call(sara, { action: "memory.add", content: "كلمة المرور: abc12345" });
  assert.equal(s.statusCode, 400); assert.equal(s.body.error, "SENSITIVE_CONTENT");
  const d = await call(dalia, { action: "memory.add", content: "my password = Hunter2xyz" });
  assert.equal(d.statusCode, 400); assert.equal(d.body.error, "SENSITIVE_CONTENT");
  assert.equal(mem.length, before);
});
test("Dalia memory lives in a separate namespace from Sara's", async () => {
  await call(dalia, { action: "memory.add", content: "تحب داليا الشاي", category: "ملاحظة" });
  const sOwner = createHash("sha256").update("code-one").digest("hex");
  assert.ok(mem.some(m => m.content === "تحب داليا الشاي" && m.owner !== sOwner));
  assert.ok(!(await call(sara, { action: "bootstrap" })).body.memory.some(m => m.content === "تحب داليا الشاي"));
});
test("Sara chat sends stored memory to the model as context", async () => {
  sent.length = 0; await call(sara, { action: "chat", message: "ماذا تعرفين عن تفضيلاتي؟" });
  assert.ok(sent.some(b => b.includes("أفضّل الاجتماعات صباحًا")));
});
