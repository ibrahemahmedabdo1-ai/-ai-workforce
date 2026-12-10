import test, { mock } from "node:test";
import assert from "node:assert/strict";

const OWNER = "d7fa7297-78f1-4504-8e10-bbd1b0d7aafe";
let script = [];
let calls = [];
const fakeSql = async (strings, ...values) => {
  const text = strings.join("?");
  calls.push({ text, values });
  const step = script.find((s) => s.match.test(text));
  if (!step) throw new Error("unexpected query: " + text.slice(0, 100));
  const out = typeof step.rows === "function" ? step.rows(values, text) : step.rows;
  if (out instanceof Error) throw out;
  return out;
};
fakeSql.transaction = async () => { throw new Error("not used"); };
mock.module("@neondatabase/serverless", { namedExports: { neon: () => fakeSql } });
process.env.WORKFORCE_ACCESS_CODE = "ops-test-code";
process.env.WORKFORCE_DATABASE_URL = "postgres://fake-host/wftest";
const { default: handler } = await import("../server/handlers/workforce.js");

function call(body, { code = "ops-test-code" } = {}) {
  const res = { statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
  return handler({ method: "POST", headers: { "x-workforce-access-code": code }, body }, res).then(() => res);
}
const owner = { match: /FROM wf_users WHERE role='owner'/, rows: [{ id: OWNER }] };
const membership = { match: /WHERE c\.id=\? AND c\.status='active' LIMIT 1/, rows: [{ id: "code-empire" }] };
const allowedTarget = { match: /SELECT c\.id FROM wf_companies c JOIN wf_memberships m/, rows: [{ id: "code-empire" }] };
const reset = (...steps) => { script = steps; calls = []; };

test("company.create creates the company and its owner membership", async () => {
  reset(owner,
    { match: /SELECT id FROM wf_companies WHERE lower\(name\)/, rows: [] },
    { match: /INSERT INTO wf_companies/, rows: [{ id: "co_test", name: "Test Co", status: "active" }] },
    { match: /INSERT INTO wf_memberships/, rows: [] },
  );
  const r = await call({ action: "company.create", name: "Test Co" });
  assert.equal(r.statusCode, 201);
  assert.equal(r.body.company.id, "co_test");
  assert.equal(calls.filter((x) => /INSERT INTO wf_companies/.test(x.text)).length, 1);
  assert.equal(calls.filter((x) => /INSERT INTO wf_memberships/.test(x.text)).length, 1);
});

test("company.create rejects an existing active company name", async () => {
  reset(owner, { match: /SELECT id FROM wf_companies WHERE lower\(name\)/, rows: [{ id: "co_existing" }] });
  const r = await call({ action: "company.create", name: "Already exists" });
  assert.equal(r.statusCode, 409);
  assert.equal(r.body.error, "COMPANY_NAME_EXISTS");
  assert.equal(calls.some((x) => /INSERT/.test(x.text)), false);
});

test("project.create validates company membership and writes an audit event", async () => {
  reset(owner, membership, allowedTarget,
    { match: /INSERT INTO wf_projects/, rows: [{ id: "proj_test", company_id: "code-empire", name: "Test Project" }] },
    { match: /INSERT INTO wf_audit_events/, rows: [] },
  );
  const r = await call({ action: "project.create", companyId: "code-empire", name: "Test Project", description: "test" });
  assert.equal(r.statusCode, 201);
  assert.equal(r.body.project.id, "proj_test");
  assert.ok(calls.some((x) => /INSERT INTO wf_audit_events/.test(x.text)));
});

test("agent.create rejects a project outside the selected company", async () => {
  reset(owner, membership, { match: /SELECT p\.id FROM wf_projects p WHERE p\.id=/, rows: [] });
  const r = await call({ action: "agent.create", companyId: "code-empire", name: "Test Agent", role: "QA", department: "QA", projectId: "foreign-project" });
  assert.equal(r.statusCode, 400);
  assert.equal(r.body.error, "PROJECT_NOT_AVAILABLE");
  assert.equal(calls.some((x) => /INSERT INTO wf_agents/.test(x.text)), false);
});

test("knowledge.upload rejects unsupported MIME types before writing", async () => {
  reset(owner, membership);
  const r = await call({ action: "knowledge.upload", companyId: "code-empire", filename: "test.exe", mimeType: "application/octet-stream", contentBase64: "aGVsbG8=" });
  assert.equal(r.statusCode, 415);
  assert.equal(r.body.error, "UNSUPPORTED_FILE_TYPE");
  assert.equal(calls.some((x) => /INSERT INTO wf_knowledge_files/.test(x.text)), false);
});

test("knowledge.upload stores a supported small file and audits it", async () => {
  reset(owner, membership,
    { match: /INSERT INTO wf_knowledge_files/, rows: [{ id: "file_test", filename: "notes.txt", mime_type: "text/plain", size_bytes: 5 }] },
    { match: /INSERT INTO wf_audit_events/, rows: [] },
  );
  const r = await call({ action: "knowledge.upload", companyId: "code-empire", filename: "notes.txt", mimeType: "text/plain", contentBase64: "aGVsbG8=" });
  assert.equal(r.statusCode, 201);
  assert.equal(r.body.file.id, "file_test");
  assert.ok(calls.some((x) => /INSERT INTO wf_audit_events/.test(x.text)));
});

test("attendance.checkin rejects an existing open attendance row", async () => {
  reset(owner, membership,
    { match: /SELECT id,status FROM wf_agents/, rows: [{ id: "e1", status: "active" }] },
    { match: /SELECT id FROM wf_attendance WHERE company_id=/, rows: [{ id: "attendance_open" }] },
  );
  const r = await call({ action: "attendance.checkin", companyId: "code-empire", agentId: "e1" });
  assert.equal(r.statusCode, 409);
  assert.equal(r.body.error, "ALREADY_CHECKED_IN");
  assert.equal(calls.some((x) => /INSERT INTO wf_attendance/.test(x.text)), false);
});

test("attendance.checkin creates a record and audit when no open row exists", async () => {
  reset(owner, membership,
    { match: /SELECT id,status FROM wf_agents/, rows: [{ id: "e1", status: "active" }] },
    { match: /SELECT id FROM wf_attendance WHERE company_id=/, rows: [] },
    { match: /INSERT INTO wf_attendance/, rows: [{ id: "attendance_new", agent_id: "e1", status: "present" }] },
    { match: /INSERT INTO wf_audit_events/, rows: [] },
  );
  const r = await call({ action: "attendance.checkin", companyId: "code-empire", agentId: "e1" });
  assert.equal(r.statusCode, 201);
  assert.equal(r.body.attendance.id, "attendance_new");
  assert.ok(calls.some((x) => /INSERT INTO wf_audit_events/.test(x.text)));
});

test("attendance.checkout returns a conflict when no open row exists", async () => {
  reset(owner, membership, { match: /UPDATE wf_attendance SET check_out=/, rows: [] });
  const r = await call({ action: "attendance.checkout", companyId: "code-empire", agentId: "e1" });
  assert.equal(r.statusCode, 409);
  assert.equal(r.body.error, "NOT_CHECKED_IN");
});

test("hr.profile.update validates grade and salary before writing", async () => {
  reset(owner, membership);
  const r = await call({ action: "hr.profile.update", companyId: "code-empire", agentId: "e1", grade: "Wizard", experienceYears: 2, monthlyBudgetUsd: 100, profile: {} });
  assert.equal(r.statusCode, 400);
  assert.equal(r.body.error, "INVALID_HR_UPDATE");
  assert.equal(calls.some((x) => /UPDATE wf_agent_profiles/.test(x.text)), false);
});

test("hr.profile.update writes a validated profile and audit", async () => {
  reset(owner, membership,
    { match: /SELECT monthly_budget_usd,profile_json FROM wf_agent_profiles/, rows: [{ monthly_budget_usd: 100, profile_json: { nationality: "Egypt" } }] },
    { match: /UPDATE wf_agent_profiles SET profile_json/, rows: [{ agent_id: "e1", grade: "Senior", experience_years: 4, monthly_budget_usd: 120 }] },
    { match: /INSERT INTO wf_audit_events/, rows: [] },
  );
  const r = await call({ action: "hr.profile.update", companyId: "code-empire", agentId: "e1", grade: "Senior", experienceYears: 4, monthlyBudgetUsd: 120, profile: { nationality: "Egypt", skills: ["QA"] } });
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.profile.grade, "Senior");
  assert.ok(calls.some((x) => /INSERT INTO wf_audit_events/.test(x.text)));
});
