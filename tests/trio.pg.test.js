// Group chat against a REAL PostgreSQL with the production sara_messages schema (disposable DB whose name ends with "test").
// Needs: psql on PATH, a disposable database whose name ends with "test" containing sara_messages (tests/fixtures/wf-schema.sql creates it),
// and WF_PG=1 PGHOST PGPORT PGUSER PGDATABASE (PGPASSWORD if required). Without WF_PG=1 every test here is reported as skipped.
// Example: WF_PG=1 PGHOST=localhost PGPORT=5432 PGUSER=postgres PGPASSWORD=... PGDATABASE=wftest npm run test:pg
import "./helpers/ensure-module-mocks.js";
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const PG = process.env.WF_PG === "1";
const lit = (v) => v === null || v === undefined ? "NULL" : "'" + String(v).replaceAll("'", "''") + "'";
let breakTable = "";
function run(text) {
  const isSelect = /^\s*SELECT/i.test(text); // wrap reads so multi-line values survive the psql text protocol
  const sqlText = isSelect ? `SELECT coalesce(json_agg(t), '[]'::json)::text AS j FROM (${text.trim().replace(/;\s*$/, "")}) t` : text;
  try {
    const out = execFileSync("psql", ["-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-c", sqlText], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    if (isSelect) return JSON.parse(out.trim());
    return /^\s*WITH/i.test(text) ? out.split("\n").filter((l) => /^\d+$/.test(l.trim())).map((id) => ({ id })) : [];
  } catch (e) { const m = /ERROR:\s+([0-9A-Z]{5}):/.exec(String(e.stderr)); throw Object.assign(new Error("db"), { name: "NeonDbError", code: m ? m[1] : "UNKNOWN" }); }
}
const pgSql = async (strings, ...values) => run(strings.reduce((acc, s, i) => acc + s + (i < values.length ? lit(values[i]) : ""), "").replace(/sara_messages/g, breakTable || "sara_messages"));
mock.module("@neondatabase/serverless", { namedExports: { neon: () => pgSql } });
process.env.WORKFORCE_ACCESS_CODE = "pg-code"; process.env.DATABASE_URL = "postgres://fake"; process.env.GEMINI_API_KEY = "fake-key"; delete process.env.WORKFORCE_DATABASE_URL;
const { default: handler } = await import("../server/handlers/trio.js");
const owner = createHash("sha256").update("trio:pg-code").digest("hex");
let prompts = []; let model = "ok";
globalThis.fetch = async (u, init) => { prompts.push(JSON.parse(init.body).contents[0].parts[0].text); if (model === "busy") return { status: 503, ok: false, text: async () => '{"error":{"message":"high demand"}}' };
  const answer = JSON.stringify({ sara: "ردّ سارة #" + prompts.length, dalia: "ردّ داليا #" + prompts.length }); return { status: 200, ok: true, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: answer }] } }] }) }; };
mock.method(console, "error", () => {}); mock.method(console, "log", () => {});
const call = (body) => { const res = { statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } }; return handler({ method: "POST", headers: { "x-workforce-access-code": "pg-code" }, body }, res).then(() => res); };
const rows = () => run(`SELECT role, content FROM sara_messages WHERE owner_id='${owner}' ORDER BY id`);

test("real DB: safety + clean slate", { skip: !PG }, () => {
  assert.match(run("SELECT current_database() d")[0].d, /test$/, "refusing to run against a non-test database");
  run(`DELETE FROM sara_messages WHERE owner_id='${owner}'`);
});
test("real DB: send, reload, continue with context; user row precedes reply row", { skip: !PG }, async () => {
  const a = await call({ action: "chat", message: "صباح الخير يا سارة وداليا" });
  assert.deepEqual([a.statusCode, a.body.persisted, a.body.sara, a.body.dalia], [200, true, "ردّ سارة #1", "ردّ داليا #1"]);
  const r = rows(); assert.deepEqual(r.map((x) => x.role), ["user", "assistant"]); assert.match(r[1].content, /^سارة: ردّ سارة #1\nداليا: ردّ داليا #1$/);
  assert.equal((await call({ action: "bootstrap" })).body.messages.length, 2);
  const b = await call({ action: "chat", message: "ما رأيكما في خطة اليوم؟" });
  assert.equal(b.statusCode, 200); assert.match(prompts[1], /صباح الخير يا سارة وداليا/); assert.match(prompts[1], /ردّ سارة #1/);
  assert.equal(rows().length, 4);
});
test("real DB: immediate identical resend does not duplicate rows or call the model again", { skip: !PG }, async () => {
  await call({ action: "chat", message: "رسالة مكررة" }); const calls = prompts.length;
  const again = await call({ action: "chat", message: "رسالة مكررة" });
  assert.equal(again.body.duplicate, true); assert.equal(prompts.length, calls); assert.equal(rows().filter((x) => x.content === "رسالة مكررة").length, 1);
});
test("real DB: apostrophes, quotes, emoji and newlines are stored intact", { skip: !PG }, async () => {
  const msg = "it's \"quoted\" 😀\nسطر ثانٍ ; DROP TABLE sara_messages; --";
  await call({ action: "chat", message: msg }); assert.ok(rows().some((x) => x.role === "user" && x.content === msg));
  assert.ok(Number(run("SELECT count(*) c FROM sara_messages")[0].c) > 0);
});
test("real DB: provider failure stores nothing and is labeled model_generation", { skip: !PG }, async () => {
  model = "busy"; const before = rows().length; const r = await call({ action: "chat", message: "فشل المزود" }); model = "ok";
  assert.deepEqual([r.statusCode, r.body.phase, r.body.persisted], [502, "model_generation", false]); assert.equal(rows().length, before);
});
test("real DB: missing table is a database_read failure with SQLSTATE 42P01 and the model is never called", { skip: !PG }, async () => {
  breakTable = "sara_messages_missing"; const n = prompts.length; const r = await call({ action: "chat", message: "x" }); breakTable = "";
  assert.deepEqual([r.statusCode, r.body.error, r.body.phase, r.body.diagnostic.code], [500, "DATABASE_READ_FAILED", "database_read", "42P01"]); assert.equal(prompts.length, n);
});
test("real DB: write failure (insert blocked) still returns the replies, persisted=false", { skip: !PG }, async () => {
  run("ALTER TABLE sara_messages ADD CONSTRAINT zz_block CHECK (content NOT LIKE 'BLOCKME%') NOT VALID");
  try { const r = await call({ action: "chat", message: "BLOCKME please" }); assert.deepEqual([r.statusCode, r.body.persisted, r.body.warning], [200, false, "SAVE_FAILED"]); assert.ok(r.body.sara);
    assert.equal(rows().filter((x) => x.content.startsWith("BLOCKME")).length, 0); }
  finally { run("ALTER TABLE sara_messages DROP CONSTRAINT zz_block"); }
});
