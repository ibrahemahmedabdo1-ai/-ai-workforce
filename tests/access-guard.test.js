import test from "node:test";
import assert from "node:assert/strict";
import { guardAccessCode, isBlocked, LIMITS } from "../api/_lib/access-guard.js";

const env = { WORKFORCE_ACCESS_CODE: "correct-horse" };
const memory = () => {
  const rows = [];
  return {
    rows,
    stats: async (ip) => ({
      ip: rows.filter((r) => !r.ok && r.ip === ip).length,
      global: rows.filter((r) => !r.ok).length,
      trusted: rows.some((r) => r.ok && r.ip === ip),
    }),
    record: async (ip, ok) => { rows.push({ ip, ok }); },
  };
};
const call = async (store, code, ip = "1.1.1.1") => {
  let status = 0;
  const res = { setHeader() {}, status(s) { status = s; return this; }, json() {} };
  const handled = await guardAccessCode({ method: "POST", headers: { "x-workforce-access-code": code, "x-real-ip": ip } }, res, { env, store });
  return handled ? status : 0;
};

test("an address is blocked after repeated wrong codes, even with the right one", async () => {
  const store = memory();
  for (let i = 0; i < LIMITS.perIp; i += 1) assert.equal(await call(store, "0000"), 0);
  assert.equal(await call(store, "correct-horse"), 429);
});

test("a distributed guess blocks new addresses but not one that signed in before", async () => {
  const store = memory();
  await call(store, "correct-horse", "9.9.9.9");
  for (let i = 0; i < LIMITS.global; i += 1) await call(store, "0000", `10.0.0.${i}`);
  assert.equal(await call(store, "0000", "8.8.8.8"), 429);
  assert.equal(await call(store, "correct-horse", "9.9.9.9"), 0);
});

test("limits", () => {
  assert.equal(isBlocked({ ip: 0, global: 0, trusted: false }), false);
  assert.equal(isBlocked({ ip: LIMITS.perIp, global: 0, trusted: true }), true);
});
