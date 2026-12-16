import test from "node:test";
import assert from "node:assert/strict";
import { runWithTiming, measure, instrumentThenable, summarize, currentTiming } from "../api/_lib/timing-core.js";

const sleep = ms => new Promise(r => setTimeout(r, ms));

test("model time and db time are accumulated separately per request", async () => {
  let t;
  await runWithTiming(async store => {
    t = store;
    await measure("model", () => sleep(30));
    await instrumentThenable(sleep(20).then(() => 1), "db"); // native promise path
    await measure("model", () => sleep(10));
  });
  assert.equal(t.modelCalls, 2); assert.equal(t.dbCalls, 1);
  assert.ok(t.modelMs >= 35 && t.modelMs < 200, String(t.modelMs));
  assert.ok(t.dbMs >= 15 && t.dbMs < 200, String(t.dbMs));
  const s = summarize(t); assert.deepEqual(Object.keys(s).sort(), ["dbCalls", "dbMs", "modelCalls", "modelMs"]);
});
test("concurrent requests do not mix their timings", async () => {
  const run = (ms) => runWithTiming(async store => { await measure("model", () => sleep(ms)); return store; });
  const [a, b] = await Promise.all([run(60), run(5)]);
  assert.ok(a.modelMs > b.modelMs + 30); assert.equal(a.modelCalls, 1); assert.equal(b.modelCalls, 1);
});
test("a failing call is still counted and the error propagates; no store means no crash", async () => {
  await assert.rejects(runWithTiming(async store => { try { await measure("db", async () => { throw new Error("x"); }); } finally { assert.equal(store.dbCalls, 1); } }), /x/);
  assert.equal(currentTiming(), null);
  assert.equal(await measure("db", async () => 7), 7);
});
test("instrumented thenable keeps its identity and extra fields (e.g. query metadata)", async () => {
  class QueryPromise extends Promise {}
  const q = Object.assign(QueryPromise.resolve([1]), { queryData: { text: "select 1" } });
  const same = instrumentThenable(q, "db"); assert.equal(same, q); assert.equal(q.queryData.text, "select 1");
  assert.deepEqual(await q, [1]); assert.deepEqual(await q, [1]);
});
test("the log summary never contains request content", () => {
  assert.equal(JSON.stringify(summarize({ dbMs: 1.4, dbCalls: 1, modelMs: 2.6, modelCalls: 1 })), '{"dbMs":1,"dbCalls":1,"modelMs":3,"modelCalls":1}');
});
