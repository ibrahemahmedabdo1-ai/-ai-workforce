import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import sara from "../api/sara.js";
import workforce from "../api/workforce.js";
import worker from "../api/worker.js";
import health from "../api/health.js";
import auth, { hashPassword, verifyPassword, validEmail, validPassword, parseCookies } from "../api/auth.js";

function response() {
  return {
    headers: {},
    statusCode: 200,
    body: undefined,
    ended: false,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    end() { this.ended = true; return this; }
  };
}

for (const [name, handler] of [["Sara", sara], ["Workforce", workforce]]) {
  test(name + ": rejects unapproved CORS preflight", async () => {
    const res = response();
    await handler({ method: "OPTIONS", headers: { origin: "https://attacker.example" } }, res);
    assert.equal(res.statusCode, 403);
    assert.equal(res.headers["Access-Control-Allow-Origin"], undefined);
  });

  test(name + ": allows configured app CORS preflight", async () => {
    const res = response();
    await handler({ method: "OPTIONS", headers: { origin: "https://ai-workforce-free.vercel.app" } }, res);
    assert.equal(res.statusCode, 204);
    assert.equal(res.headers["Access-Control-Allow-Origin"], "https://ai-workforce-free.vercel.app");
    assert.equal(res.headers["Cache-Control"], "no-store");
  });

  test(name + ": refuses API access when auth database is not configured", async () => {
    const res = response();
    await handler({ method: "POST", headers: {}, body: {} }, res);
    assert.equal(res.statusCode, 503);
    assert.ok(["NOT_CONFIGURED","DATABASE_NOT_CONFIGURED"].includes(res.body?.error));
  });
}

test("Health: exposes configuration booleans without revealing secret values", async () => {
  const res = response();
  health({ method: "GET", headers: { origin: "https://attacker.example" } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body?.ok, true);
  assert.equal(typeof res.body?.checks?.saraDatabaseConfigured, "boolean");
  assert.equal(typeof res.body?.checks?.workforceDatabaseConfigured, "boolean");
  assert.equal(typeof res.body?.checks?.modelConfigured, "boolean");
  assert.equal(res.headers["Access-Control-Allow-Origin"], undefined);
  assert.equal(res.headers["Cache-Control"], "no-store");
  assert.match(res.body?.note || "", /not tested/i);
});

test("Health: rejects non-GET methods", async () => {
  const res = response();
  health({ method: "POST", headers: {} }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.body?.error, "METHOD_NOT_ALLOWED");
});

test("Auth: password hashes verify without storing plaintext", async () => {
  const password = "Correct-Horse-Battery-42";
  const encoded = await hashPassword(password);
  assert.notEqual(encoded, password);
  assert.equal(encoded.startsWith("scrypt$16384$8$1$"), true);
  assert.equal(await verifyPassword(password, encoded), true);
  assert.equal(await verifyPassword("incorrect-password", encoded), false);
});
test("Auth: validates email and password policy", () => {
  assert.equal(validEmail("Owner@Example.com"), true);
  assert.equal(validEmail("not-an-email"), false);
  assert.equal(validPassword("long-enough-password"), true);
  assert.equal(validPassword("short"), false);
});
test("Auth: parses the HttpOnly session cookie", () => {
  assert.equal(parseCookies("other=x; aw_session=abc123").aw_session, "abc123");
});
test("Auth: rejects unknown CORS preflight origins", async () => {
  const res=response();
  await auth({method:"OPTIONS",headers:{origin:"https://attacker.example"}},res);
  assert.equal(res.statusCode,403);
});

test("Background worker: rejects unauthenticated requests before database access", async () => {
  const res=response();
  await worker({method:"POST",headers:{},body:{}},res);
  assert.equal(res.statusCode,401);
  assert.equal(res.body?.error,"UNAUTHORIZED");
});
test("Background worker: rejects non-POST methods", async () => {
  const res=response();
  await worker({method:"GET",headers:{},body:{}},res);
  assert.equal(res.statusCode,405);
  assert.equal(res.body?.error,"METHOD_NOT_ALLOWED");
});

test("Sara: company context is gated by an active membership and scoped by company ID", () => {
  const source=readFileSync(new URL("../api/sara.js", import.meta.url),"utf8");
  assert.ok(source.includes("JOIN wf_companies c ON c.id=m.company_id AND c.status='active'"));
  assert.ok(source.includes("m.company_id=${teamCompanyId} AND m.user_id=${user.id} AND m.status='active'"));
  assert.match(source,/FROM wf_agents WHERE company_id=\$\{teamCompanyId\}/);
  assert.match(source,/FROM wf_tasks t .*WHERE t\.company_id=\$\{teamCompanyId\}/s);
  assert.match(source,/FROM wf_runs WHERE company_id=\$\{teamCompanyId\}/);
});
test("Workforce: bootstrap data and notifications are company scoped", () => {
  const source=readFileSync(new URL("../api/workforce.js", import.meta.url),"utf8");
  assert.match(source,/WHERE company_id=\$\{company\} ORDER BY created_at DESC LIMIT 50/);
  assert.match(source,/FROM wf_notifications WHERE company_id=\$\{company\}/);
  assert.match(source,/WHERE id=\$\{agentId\} AND company_id=\$\{company\}/);
});


test("Android: loads the hosted HTTPS origin so secure auth cookies are first-party", () => {
  const source = readFileSync(new URL("../android/app/src/main/java/com/aiworkforce/app/MainActivity.java", import.meta.url), "utf8");
  assert.match(source, /cookieManager\.setAcceptCookie\(true\)/);
  assert.match(source, /webView\.loadUrl\(APP_URL\s*\+\s*["\']sara\.html["\']\)/);
  assert.match(source, /https:\/\/ai-workforce-free-git-release-hardening-and-0ea7b5-otpprovider\.vercel\.app/);
  assert.doesNotMatch(source, /file:\/\/\/android_asset/);
});
