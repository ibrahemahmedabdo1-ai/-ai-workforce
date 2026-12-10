import test, { mock } from "node:test";
import assert from "node:assert/strict";

const OWNER = "owner-team-test";
const COMPANY = "code-empire";
const PROJECT = "proj-otpprovider";
let calls = [];
let people = [{ id: "e1", name: "QA", role: "Quality Analyst", department: "QA", instructions: "Review carefully", project_name: "OTPProvider", profile_json: {} }];
let history = [];
let geminiReplies = [];
const fakeSql = async (strings, ...values) => {
  const text = strings.join("?");
  calls.push({ text, values });
  if (/SELECT id FROM wf_users WHERE role='owner'/.test(text)) return [{ id: OWNER }];
  if (/SELECT 1 FROM wf_companies x JOIN wf_memberships/.test(text)) return [{ ok: 1 }];
  if (/SELECT id FROM wf_projects WHERE id=/.test(text)) return [{ id: PROJECT }];
  if (/INSERT INTO wf_team_messages/.test(text) && text.includes("'owner'")) return [];
  if (/SELECT a\.id,a\.name,a\.role,a\.department,a\.instructions/.test(text)) return people;
  if (/SELECT sender_type,agent_id,content FROM wf_team_messages/.test(text)) return history;
  if (/SELECT m\.id,m\.sender_type,m\.agent_id,m\.content/.test(text)) return history;
  if (/INSERT INTO wf_team_messages/.test(text) && text.includes("'agent'")) {
    return [{ id: "reply-1", agent_id: values[3], content: values[4], model: values[5], created_at: "2026-12-10T00:00:00Z" }];
  }
  throw new Error("unexpected query: " + text.slice(0, 120));
};
mock.module("@neondatabase/serverless", { namedExports: { neon: () => fakeSql } });
process.env.WORKFORCE_ACCESS_CODE = "team-test-code";
process.env.WORKFORCE_DATABASE_URL = "postgres://fake-host/wftest";
process.env.GEMINI_API_KEY = "fake-gemini-key";
const { default: handler } = await import("../server/handlers/team.js");

const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const next = geminiReplies.shift();
  if (next === undefined) throw new Error("unexpected Gemini call");
  return { ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: next }] } }] }) };
};
function call(body, { code = "team-test-code", method = "POST" } = {}) {
  const res = { statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
  return handler({ method, headers: { "x-workforce-access-code": code }, body }, res).then(() => res);
}
const reset = () => { calls = []; people = [{ id: "e1", name: "QA", role: "Quality Analyst", department: "QA", instructions: "Review carefully", project_name: "OTPProvider", profile_json: {} }]; history = []; geminiReplies = []; };

test("group chat rejects sensitive OTP or credential content before saving a message", async () => {
  reset();
  const r = await call({ action: "group.chat", companyId: COMPANY, projectId: PROJECT, message: "send OTP code 123456" });
  assert.equal(r.statusCode, 400);
  assert.equal(r.body.error, "SENSITIVE_INPUT_BLOCKED");
  assert.equal(calls.some((x) => /INSERT INTO wf_team_messages/.test(x.text)), false);
});

test("group chat stores owner message and selected employee reply in isolated company/project context", async () => {
  reset();
  geminiReplies = ['{"agent_ids":["e1"]}', "سأراجع ذلك وأعود إليك بالنتيجة."];
  const r = await call({ action: "group.chat", companyId: COMPANY, projectId: PROJECT, message: "راجع حالة المهام المفتوحة." });
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.replies.length, 1);
  assert.equal(r.body.replies[0].employee_name, "QA");
  assert.equal(r.body.replies[0].content, "سأراجع ذلك وأعود إليك بالنتيجة.");
  const inserts = calls.filter((x) => /INSERT INTO wf_team_messages/.test(x.text));
  assert.equal(inserts.length, 2);
  assert.ok(inserts.every((x) => x.values[0] === COMPANY && x.values[1] === OWNER && x.values[2] === PROJECT));
});

test("group chat returns an empty team response without calling Gemini when no employees are active", async () => {
  reset();
  people = [];
  const r = await call({ action: "group.chat", companyId: COMPANY, projectId: PROJECT, message: "من يستطيع مساعدتي؟" });
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body.replies, []);
  assert.equal(geminiReplies.length, 0);
});

test("group history is scoped to the authenticated owner, company and project", async () => {
  reset();
  history = [{ id: "m1", sender_type: "owner", content: "مرحبا", employee_name: null }];
  const r = await call({ action: "group.history", companyId: COMPANY, projectId: PROJECT });
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.messages.length, 1);
  const q = calls.find((x) => /SELECT m\.id,m\.sender_type,m\.agent_id,m\.content/.test(x.text));
  assert.ok(q);
  assert.ok(q.text.includes("owner_id=?"));
  assert.ok(q.text.includes("project_id=?"));
});

test("team endpoint rejects an invalid access code without querying the database", async () => {
  reset();
  const r = await call({ action: "group.history", companyId: COMPANY, projectId: PROJECT }, { code: "bad" });
  assert.equal(r.statusCode, 401);
  assert.equal(calls.length, 0);
});

test.after(() => { globalThis.fetch = originalFetch; });
