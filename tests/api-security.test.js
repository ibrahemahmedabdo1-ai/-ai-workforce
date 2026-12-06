import test from "node:test";
import assert from "node:assert/strict";
import sara from "../api/sara.js";
import workforce from "../api/workforce.js";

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

  test(name + ": rejects requests without the shared access code", async () => {
    const res = response();
    await handler({ method: "POST", headers: {}, body: {} }, res);
    assert.equal(res.statusCode, 401);
    assert.equal(res.body?.error, "UNAUTHORIZED");
  });
}
