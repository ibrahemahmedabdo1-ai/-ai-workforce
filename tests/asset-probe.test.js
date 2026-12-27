import test from "node:test";
import assert from "node:assert/strict";
import { probeAsset, probeCandidates, describeProbe } from "../web/asset-probe.js";

const mk = (status, headers, body) => async () => ({ status, headers: { get: k => headers[k.toLowerCase()] ?? null }, arrayBuffer: async () => body });
const GLB = new TextEncoder().encode("glTF\x02\x00\x00\x00\x10\x00\x00\x00").buffer;

test("valid GLB: ok with size from content-range", async () => {
  const r = await probeAsset("/a.glb", mk(206, { "content-type": "model/gltf-binary", "content-range": "bytes 0-11/12902608" }, GLB));
  assert.equal(r.ok, true); assert.equal(r.bytes, 12902608); assert.equal(r.magic, true);
});
test("streaming probe reads only the GLB header and cancels the remaining download", async () => {
  let reads = 0, cancelled = false;
  const response = {
    status: 200,
    headers: { get: k => k === "content-type" ? "model/gltf-binary" : k === "content-length" ? "12902608" : null },
    body: { getReader: () => ({
      read: async () => { reads++; return { done: false, value: new TextEncoder().encode("glTF" + "x".repeat(1024)) }; },
      cancel: async () => { cancelled = true; }
    }) }
  };
  const r = await probeAsset("/large.glb", async () => response);
  assert.equal(r.ok, true); assert.equal(r.bytes, 12902608);
  assert.equal(reads, 1); assert.equal(cancelled, true);
});

test("404 is reported with its status, not as success", async () => {
  const r = await probeAsset("/a.glb", mk(404, { "content-type": "text/html" }, new ArrayBuffer(0)));
  assert.equal(r.ok, false); assert.equal(r.status, 404); assert.match(r.error, /404/);
});
test("HTML fallback served with 200 is detected as not a GLB", async () => {
  const r = await probeAsset("/a.glb", mk(200, { "content-type": "text/html" }, new TextEncoder().encode("<!doctype html>").buffer));
  assert.equal(r.ok, false); assert.match(r.error, /HTML/);
});
test("network failure is captured", async () => {
  const r = await probeAsset("/a.glb", async () => { throw new Error("boom"); });
  assert.equal(r.ok, false); assert.match(r.error, /boom/);
});
test("each candidate is probed independently and described", async () => {
  const f = async url => url.includes("good") ? mk(200, { "content-type": "model/gltf-binary", "content-length": "12" }, GLB)() : mk(404, {}, new ArrayBuffer(0))();
  const rs = await probeCandidates(["/bad.glb", "/good.glb", "/bad.glb"], f);
  assert.equal(rs.length, 2); assert.deepEqual(rs.map(r => r.ok), [false, true]);
  assert.match(describeProbe(rs), /HTTP 404/);
});
