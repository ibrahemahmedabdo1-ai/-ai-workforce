import "./helpers/ensure-module-mocks.js";
import test, { mock } from "node:test";
import assert from "node:assert/strict";

let calls = [];
const fakeSql = async (strings, ...values) => {
  const query = strings.join("?");
  calls.push({ query, values });
  if (/SELECT id FROM wf_users/.test(query)) return [{ id: "owner-test" }];
  if (/SELECT 1 FROM wf_companies/.test(query)) return [{ ok: 1 }];
  if (/SELECT p\.profile_json->>'photoUrl' AS photo_url/.test(query)) return [{ photo_url: "data:image/webp;base64,AAAA" }];
  if (/SELECT a.id,a.name,p\.profile_json->>'photoUrl' AS photo_url/.test(query)) return [{ id: "ce-secretary", name: "داليا", photo_url: null }, { id: "ce-product", name: "رامي", photo_url: "https://api.dicebear.com/9.x/notionists/svg?seed=rami" }];
  throw new Error("Unexpected SQL in test: " + query.slice(0, 100));
};
mock.module("@neondatabase/serverless", { namedExports: { neon: () => fakeSql } });
process.env.WORKFORCE_ACCESS_CODE = "image-test-code";
process.env.WORKFORCE_DATABASE_URL = "postgres://test/test";
delete process.env.GEMINI_IMAGE_GENERATION_ENABLED;

const { default: handler } = await import("../server/handlers/image.js");
const call = (body, code = "image-test-code", method = "POST") => {
  const res = { statusCode: 200, body: null, setHeader() {}, status(n) { this.statusCode = n; return this; }, json(v) { this.body = v; return this; }, end() { return this; } };
  return handler({ method, headers: { "x-workforce-access-code": code }, body }, res).then(() => res);
};

test("image API rejects missing or invalid access code before database access", async () => {
  calls = [];
  assert.equal((await call({ action: "employee.photo" }, "")).statusCode, 401);
  assert.equal((await call({ action: "employee.photo" }, "wrong")).statusCode, 401);
  assert.equal(calls.length, 0);
});

test("photo retrieval is owner-scoped and returns the saved image only", async () => {
  calls = [];
  const result = await call({ action: "employee.photo", companyId: "code-empire", agentId: "ce-secretary" });
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.ok, true);
  assert.equal(result.body.photoUrl, "data:image/webp;base64,AAAA");
  assert.ok(calls.some(x => /wf_users/.test(x.query)));
  assert.ok(calls.some(x => /wf_memberships/.test(x.query)));
});

test("missing-photo batch lists incomplete employees across projects", async () => {
  calls = [];
  const result = await call({ action: "employee.missing", companyId: "code-empire" });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.body.employees, [{ id: "ce-secretary", name: "داليا" }, { id: "ce-product", name: "رامي" }]);
  assert.equal(result.body.total, 2);
});

test("employee generation remains disabled by default and cannot invoke Gemini", async () => {
  calls = [];
  const result = await call({ action: "employee.generate", companyId: "code-empire", agentId: "ce-secretary" });
  assert.equal(result.statusCode, 503);
  assert.equal(result.body.error, "IMAGE_GENERATION_DISABLED");
  assert.equal(calls.length, 0);
});

test("only POST is allowed", async () => {
  const result = await call({}, "image-test-code", "GET");
  assert.equal(result.statusCode, 405);
});
