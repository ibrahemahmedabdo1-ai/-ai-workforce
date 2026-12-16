// Per-request timing split (database vs model) without touching request data. AsyncLocalStorage keeps it request-scoped.
import { AsyncLocalStorage } from "node:async_hooks";
const als = new AsyncLocalStorage();

export function runWithTiming(fn) {
  const store = { dbMs: 0, dbCalls: 0, modelMs: 0, modelCalls: 0 };
  return als.run(store, () => fn(store));
}
export function currentTiming() { return als.getStore() || null; }
function add(kind, ms) { const s = als.getStore(); if (s) { s[kind + "Ms"] += ms; s[kind + "Calls"] += 1; } }

export async function measure(kind, fn) {
  const t = performance.now();
  try { return await fn(); } finally { add(kind, performance.now() - t); }
}
/** Instruments a thenable (query) in place, keeping its identity; time is counted from the first await. */
export function instrumentThenable(p, kind = "db") {
  if (!p || typeof p.then !== "function" || p.__timed) return p;
  // `await` takes a fast path for plain native promises and would skip an overridden `then`, so those are wrapped instead.
  if (p.constructor === Promise) {
    const store0 = als.getStore(); const t0 = performance.now();
    const timedP = p.then(v => { if (store0) { store0[kind + "Ms"] += performance.now() - t0; store0[kind + "Calls"] += 1; } return v; },
      e => { if (store0) { store0[kind + "Ms"] += performance.now() - t0; store0[kind + "Calls"] += 1; } throw e; });
    return timedP;
  }
  const orig = p.then; let timed = null;
  const store = als.getStore();
  p.then = function (res, rej) {
    if (!timed) {
      const t = performance.now();
      const done = () => { if (store) { store[kind + "Ms"] += performance.now() - t; store[kind + "Calls"] += 1; } };
      timed = orig.call(p, v => { done(); return v; }, e => { done(); throw e; });
    }
    return timed.then(res, rej);
  };
  Object.defineProperty(p, "__timed", { value: true });
  return p;
}
export function summarize(store) {
  return store ? { dbMs: Math.round(store.dbMs), dbCalls: store.dbCalls, modelMs: Math.round(store.modelMs), modelCalls: store.modelCalls } : {};
}
