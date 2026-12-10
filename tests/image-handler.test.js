import test from "node:test";
import assert from "node:assert/strict";

process.env.WORKFORCE_ACCESS_CODE = "image-test-code";
const { default: handler } = await import("../server/handlers/image.js");

function call(body, { code = "image-test-code", method = "POST" } = {}) {
  const res = { statusCode: 200, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
  return handler({ method, headers: { "x-workforce-access-code": code }, body }, res).then(() => res);
}

test("image endpoint rejects unauthenticated requests", async () => {
  const r = await call({ prompt: "portrait" }, { code: "wrong" });
  assert.equal(r.statusCode, 401);
  assert.equal(r.body.error, "UNAUTHORIZED");
});

test("image endpoint rejects non-POST methods", async () => {
  const r = await call({}, { method: "GET" });
  assert.equal(r.statusCode, 405);
  assert.equal(r.body.error, "METHOD_NOT_ALLOWED");
});

test("image endpoint rejects an empty prompt before calling Gemini", async () => {
  const original = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("should not be called"); };
  try {
    const r = await call({ prompt: "  " });
    assert.equal(r.statusCode, 400);
    assert.equal(r.body.error, "INVALID_PROMPT");
    assert.equal(called, false);
  } finally { globalThis.fetch = original; }
});

test("image generation stays disabled by default and does not call the provider", async () => {
  const original = globalThis.fetch;
  const oldEnabled = process.env.GEMINI_IMAGE_GENERATION_ENABLED;
  const oldKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_IMAGE_GENERATION_ENABLED;
  delete process.env.GEMINI_API_KEY;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("should not be called"); };
  try {
    const r = await call({ prompt: "a fictional adult character portrait", context: "conversation context" });
    assert.equal(r.statusCode, 502);
    assert.equal(r.body.kind, "disabled");
    assert.equal(called, false);
  } finally {
    globalThis.fetch = original;
    if (oldEnabled === undefined) delete process.env.GEMINI_IMAGE_GENERATION_ENABLED; else process.env.GEMINI_IMAGE_GENERATION_ENABLED = oldEnabled;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey;
  }
});

test("image endpoint returns image bytes from a mocked Gemini response without exposing the key", async () => {
  const original = globalThis.fetch;
  const oldEnabled = process.env.GEMINI_IMAGE_GENERATION_ENABLED;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.GEMINI_IMAGE_MODEL;
  process.env.GEMINI_IMAGE_GENERATION_ENABLED = "true";
  process.env.GEMINI_API_KEY = "fake-image-key";
  process.env.GEMINI_IMAGE_MODEL = "gemini-test-image";
  let sent = null;
  globalThis.fetch = async (url, init) => {
    sent = { url, headers: init.headers, body: JSON.parse(init.body) };
    return { ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "aGVsbG8=" } }] } }] }) };
  };
  try {
    const r = await call({ prompt: "portrait", context: "recent chat" });
    assert.equal(r.statusCode, 200);
    assert.equal(r.body.mimeType, "image/png");
    assert.equal(r.body.imageData, "aGVsbG8=");
    assert.equal(r.body.model, "gemini-test-image");
    assert.ok(sent.url.includes("gemini-test-image:generateContent"));
    assert.equal(sent.headers["x-goog-api-key"], "fake-image-key");
    assert.ok(JSON.stringify(r.body).includes("aGVsbG8="));
    assert.ok(!JSON.stringify(r.body).includes("fake-image-key"));
    assert.ok(JSON.stringify(sent.body).includes("recent chat"));
  } finally {
    globalThis.fetch = original;
    if (oldEnabled === undefined) delete process.env.GEMINI_IMAGE_GENERATION_ENABLED; else process.env.GEMINI_IMAGE_GENERATION_ENABLED = oldEnabled;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.GEMINI_IMAGE_MODEL; else process.env.GEMINI_IMAGE_MODEL = oldModel;
  }
});

test("image endpoint maps provider quota to HTTP 429", async () => {
  const original = globalThis.fetch;
  const oldEnabled = process.env.GEMINI_IMAGE_GENERATION_ENABLED;
  const oldKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_IMAGE_GENERATION_ENABLED = "true";
  process.env.GEMINI_API_KEY = "fake-image-key";
  globalThis.fetch = async () => ({ ok: false, status: 429, text: async () => JSON.stringify({ error: { message: "quota exceeded" } }) });
  try {
    const r = await call({ prompt: "portrait" });
    assert.equal(r.statusCode, 429);
    assert.equal(r.body.kind, "quota");
  } finally {
    globalThis.fetch = original;
    if (oldEnabled === undefined) delete process.env.GEMINI_IMAGE_GENERATION_ENABLED; else process.env.GEMINI_IMAGE_GENERATION_ENABLED = oldEnabled;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey;
  }
});
