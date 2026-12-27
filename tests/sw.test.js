import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function load() {
  const handlers = {}; const store = new Map(); let online = true; let served = "NEW";
  const cache = { put: async (r, v) => { store.set(r.url, v); }, addAll: async () => {} };
  const ctx = { self: { location: { origin: "https://x.test" }, addEventListener: (t, f) => { handlers[t] = f; }, skipWaiting() {}, clients: { claim() {} } },
    caches: { open: async () => cache, match: async r => store.get(r.url), keys: async () => [], delete: async () => {} },
    fetch: async () => { if (!online) throw new Error("offline"); return { ok: true, status: 200, type: "basic", body: served, clone() { return { ...this }; } }; },
    Response: { error: () => ({ error: true }) }, URL, Promise };
  vm.runInNewContext(readFileSync(new URL("../web/sw.js", import.meta.url), "utf8"), ctx);
  const req = (path, method = "GET") => ({ url: "https://x.test" + path, method });
  const fire = async (r) => { let out; handlers.fetch({ request: r, respondWith: p => { out = p; } }); return out === undefined ? undefined : await out; };
  return { fire, req, setOnline: v => { online = v; }, setServed: v => { served = v; }, store };
}
test("online: always serves the fresh network copy (no stale cache-first), and refreshes the cache", async () => {
  const sw = load(); const r = sw.req("/app.js");
  assert.equal((await sw.fire(r)).body, "NEW");
  sw.setServed("NEWER"); assert.equal((await sw.fire(r)).body, "NEWER");
  assert.equal(sw.store.get(r.url).body, "NEWER");
});
test("offline: falls back to the last cached copy, or a network error when never cached", async () => {
  const sw = load(); const r = sw.req("/app.js"); await sw.fire(r); sw.setOnline(false);
  assert.equal((await sw.fire(r)).body, "NEW");
  assert.equal((await sw.fire(sw.req("/other.js"))).error, true);
});
test("API calls and non-GET requests are never intercepted", async () => {
  const sw = load();
  assert.equal(await sw.fire(sw.req("/api/workforce")), undefined);
  assert.equal(await sw.fire(sw.req("/app.js", "POST")), undefined);
});
test("large binary assets (GLB) are never copied into the cache", async () => {
  const sw = load(); const r = sw.req("/assets/characters/sara.glb"); await sw.fire(r);
  assert.equal(sw.store.has(r.url), false);
});
