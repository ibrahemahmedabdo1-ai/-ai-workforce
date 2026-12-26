import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cleanText, normalizeTaskInput, taskIdFor, createTaskAtomic, classifyDbError, InputError } from "../api/_lib/task-create.js";

const OWNER = "d7fa7297-78f1-4504-8e10-bbd1b0d7aafe";
const hasLoneSurrogate = (s) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

// ---------- pure unit tests ----------
test("cleanText rejects NUL and repairs lone surrogates", () => {
  assert.throws(() => cleanText("a\u0000b"), (e) => e instanceof InputError && e.error === "INVALID_CHARACTERS");
  assert.equal(hasLoneSurrogate(cleanText("x\uD83D")), false);
  assert.equal(cleanText("مرحبا 😀"), "مرحبا 😀");
});
test("slice(0,240) through an emoji can no longer break the audit jsonb", () => {
  const raw = ("ا".repeat(239) + "😀").slice(0, 240);            // what agent.js used to send
  assert.equal(hasLoneSurrogate(raw), true);                        // the old input really was malformed
  const fixed = cleanText(raw, 240);
  assert.equal(hasLoneSurrogate(fixed), false);
  assert.equal(hasLoneSurrogate(JSON.stringify({ title: fixed })), false);
});
test("normalizeTaskInput validates title, priority, due date and request id", () => {
  const bad = (b, code) => assert.throws(() => normalizeTaskInput(b), (e) => e.error === code);
  bad({ title: "   " }, "INVALID_TASK"); bad({ title: "x".repeat(241) }, "INVALID_TASK");
  bad({ title: "t", priority: "critical" }, "INVALID_PRIORITY"); bad({ title: "t", dueAt: "not-a-date" }, "INVALID_DUE_DATE");
  bad({ title: "t", requestId: "short" }, "INVALID_REQUEST_ID"); bad({ title: "t", requestId: "a b c d e f g h" }, "INVALID_REQUEST_ID");
  const ok = normalizeTaskInput({ title: " مهمة ", description: "d", priority: "high", dueAt: "2026-12-31T10:00:00Z", requestId: "req-12345678" });
  assert.deepEqual([ok.title, ok.priority, ok.dueAt, ok.requestId], ["مهمة", "high", "2026-12-31T10:00:00.000Z", "req-12345678"]);
});
test("taskIdFor is deterministic per (company, owner, request) and UUID-shaped", () => {
  const a = taskIdFor("otpprovider", OWNER, "req-12345678");
  assert.equal(a, taskIdFor("otpprovider", OWNER, "req-12345678"));
  assert.notEqual(a, taskIdFor("code-empire", OWNER, "req-12345678"));
  assert.notEqual(a, taskIdFor("otpprovider", OWNER, "req-87654321"));
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(taskIdFor("c", OWNER, null), taskIdFor("c", OWNER, null));
});
test("createTaskAtomic never reports success when the audit row was not written", async () => {
  const sql = async () => [{ id: "t1", audit_rows: 0 }];
  await assert.rejects(createTaskAtomic(sql, { company: "c", owner: OWNER, input: normalizeTaskInput({ title: "t" }) }), (e) => e.code === "AUDIT_NOT_WRITTEN");
});
test("practice mode is durably marked in the same atomic audit record", async () => {
  let captured;
  const sql = async (strings, ...values) => { captured = { text: strings.join("?"), values }; return [{ id: "practice-task", audit_rows: 1 }]; };
  const input = normalizeTaskInput({ title: "تمرين آمن", requestId: "req-practice-001" });
  await createTaskAtomic(sql, { company: "c", owner: OWNER, agentId: "e1", projectId: "p1", input, practice: true });
  const details = JSON.parse(captured.values[captured.values.length - 1]);
  assert.equal(details.practice, true);
  assert.equal(details.title, "تمرين آمن");
});

test("classifyDbError maps codes, never leaks the message", () => {
  const leak = "Key (title)=(secret-value) already exists";
  const c = (code, extra = {}) => classifyDbError({ code, message: leak, ...extra });
  assert.equal(c("23503", { constraint: "wf_tasks_agent_id_fkey" }).kind, "reference_missing");
  assert.equal(c("23503", { constraint: "wf_tasks_agent_id_fkey" }).constraint, "wf_tasks_agent_id_fkey");
  assert.equal(c("22P02").kind, "invalid_data"); assert.equal(c("22021").status, 400);
  assert.equal(c("57P01").kind, "db_unavailable"); assert.equal(classifyDbError(new Error("fetch failed")).kind, "db_unavailable");
  assert.equal(c("AUDIT_NOT_WRITTEN").kind, "audit_failed"); assert.equal(c("XX000").kind, "storage_error");
  for (const code of ["23503", "22P02", "57P01", "XX000"]) assert.ok(!JSON.stringify(c(code)).includes("secret-value"));
  for (const code of ["23503", "22P02", "57P01", "XX000"]) assert.match(c(code).userMessage, /[؀-ۿ]/);
});

// ---------- real SQL against PostgreSQL (set WF_PG=1 and PGHOST/PGPORT/PGUSER/PGDATABASE) ----------
const PG = process.env.WF_PG === "1";
const lit = (v) => v === null || v === undefined ? "NULL" : "'" + String(v).replaceAll("'", "''") + "'";
function run(text) {
  try {
    const out = execFileSync("psql", ["-X", "-A", "-P", "footer=off", "-F", "\x1f", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-c", text], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const lines = out.trim().split("\n").filter(Boolean); if (lines.length < 1) return [];
    const head = lines[0].split("\x1f");
    return lines.slice(1).map((l) => Object.fromEntries(l.split("\x1f").map((v, i) => [head[i], v])));
  } catch (e) { const m = /ERROR:\s+([0-9A-Z]{5}):/.exec(String(e.stderr)); throw Object.assign(new Error("db"), { code: m ? m[1] : "UNKNOWN" }); }
}
const pgSql = (strings, ...values) => run(strings.reduce((acc, s, i) => acc + s + (i < values.length ? lit(values[i]) : ""), ""));
const count = (t, w = "true") => Number(run(`SELECT count(*) c FROM ${t} WHERE ${w}`)[0].c);
const inp = (o = {}) => normalizeTaskInput({ title: "اختبار", description: "d", ...o });
const base = { company: "otpprovider", owner: OWNER, agentId: "e1", projectId: "p1" };

test("SQL: legacy rows exist before the tests (to prove they stay untouched)", { skip: !PG }, () => {
  // Safety: only ever reset a disposable database whose name ends with "test".
  assert.match(run("SELECT current_database() d")[0].d, /test$/, "refusing to run against a non-test database");
  run("DELETE FROM wf_audit_events; DELETE FROM wf_tasks; DROP TRIGGER IF EXISTS wf_fail_audit_t ON wf_audit_events");
  run(`INSERT INTO wf_tasks(id,company_id,title,created_by) VALUES('legacy-1','otpprovider','قديمة','${OWNER}')`);
  run(`INSERT INTO wf_audit_events(company_id,actor_id,actor_type,event_type,resource_type,resource_id) VALUES('otpprovider','${OWNER}','owner','task.created','task','legacy-1')`);
  assert.equal(count("wf_tasks"), 1);
});
test("SQL: success writes the task AND its audit event together", { skip: !PG }, async () => {
  const { task, created } = await createTaskAtomic(pgSql, { ...base, input: inp({ requestId: "req-success-001" }) });
  assert.equal(created, true);
  assert.equal(count("wf_tasks", `id='${task.id}'`), 1);
  assert.equal(count("wf_audit_events", `resource_type='task' AND resource_id='${task.id}' AND event_type='task.created' AND actor_id='${OWNER}'`), 1);
  assert.equal(task.project_id, "p1"); assert.equal(task.status, "queued");
});
test("SQL: retrying the same request id creates NO duplicate task or audit", { skip: !PG }, async () => {
  const a = await createTaskAtomic(pgSql, { ...base, input: inp({ requestId: "req-retry-0001" }) });
  const b = await createTaskAtomic(pgSql, { ...base, input: inp({ requestId: "req-retry-0001" }) });
  assert.equal(a.created, true); assert.equal(b.created, false); assert.equal(a.task.id, b.task.id);
  assert.equal(count("wf_tasks", `id='${a.task.id}'`), 1);
  assert.equal(count("wf_audit_events", `resource_id='${a.task.id}'`), 1);
});
test("SQL: audit failure rolls the task back (no orphan task), and a later retry succeeds once", { skip: !PG }, async () => {
  run(`CREATE OR REPLACE FUNCTION wf_fail_audit() RETURNS trigger AS $$ BEGIN IF NEW.details->>'title'='FAIL_AUDIT' THEN RAISE EXCEPTION 'forced audit failure' USING ERRCODE='XX001'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
  run(`CREATE TRIGGER wf_fail_audit_t BEFORE INSERT ON wf_audit_events FOR EACH ROW EXECUTE FUNCTION wf_fail_audit()`);
  const before = count("wf_tasks");
  await assert.rejects(createTaskAtomic(pgSql, { ...base, input: inp({ title: "FAIL_AUDIT", requestId: "req-rollback-01" }) }), (e) => e.code === "XX001");
  assert.equal(count("wf_tasks"), before, "task must not remain after audit failure");
  assert.equal(count("wf_audit_events", "details->>'title'='FAIL_AUDIT'"), 0);
  run("DROP TRIGGER wf_fail_audit_t ON wf_audit_events");
  const retry = await createTaskAtomic(pgSql, { ...base, input: inp({ title: "FAIL_AUDIT", requestId: "req-rollback-01" }) });
  assert.equal(retry.created, true); assert.equal(count("wf_tasks"), before + 1);
});
test("SQL: unknown agent or company fails with 23503 and saves nothing", { skip: !PG }, async () => {
  const t0 = count("wf_tasks"), a0 = count("wf_audit_events");
  await assert.rejects(createTaskAtomic(pgSql, { ...base, agentId: "ghost", input: inp({ requestId: "req-ghost-agent" }) }), (e) => e.code === "23503");
  await assert.rejects(createTaskAtomic(pgSql, { ...base, company: "no-company", input: inp({ requestId: "req-ghost-compa" }) }), (e) => e.code === "23503");
  assert.equal(count("wf_tasks"), t0); assert.equal(count("wf_audit_events"), a0);
});
test("SQL: the old failure input (lone surrogate) is rejected by jsonb, the new code repairs it first", { skip: !PG }, async () => {
  const raw = ("ا".repeat(239) + "😀").slice(0, 240);
  assert.throws(() => run(`SELECT '${JSON.stringify({ title: raw })}'::jsonb`), (e) => e.code === "22P02");
  const { task } = await createTaskAtomic(pgSql, { ...base, input: inp({ title: cleanText(raw, 240), requestId: "req-emoji-0001" }) });
  assert.equal(count("wf_audit_events", `resource_id='${task.id}'`), 1);
});
test("SQL: legacy tasks and audit rows are unchanged after all of the above", { skip: !PG }, () => {
  assert.equal(count("wf_tasks", "id='legacy-1' AND title='قديمة' AND status='queued'"), 1);
  assert.equal(count("wf_audit_events", "resource_id='legacy-1'"), 1);
});
