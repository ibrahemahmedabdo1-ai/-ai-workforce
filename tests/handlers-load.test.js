// Regression: a syntax error in any route handler takes that whole API route down (it happened to /api/sara). Every handler must at least load.
import "./helpers/ensure-module-mocks.js";
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";

mock.module("@neondatabase/serverless", { namedExports: { neon: () => async () => [] } });
const dir = new URL("../server/handlers/", import.meta.url);
for (const f of readdirSync(dir).filter((x) => x.endsWith(".js"))) {
  test("handler loads and exports a function: " + f, async () => {
    const m = await import(new URL(f, dir).href);
    assert.equal(typeof m.default, "function");
  });
}
test("every route in api/[...route].js points at an existing handler file", async () => {
  const { readFileSync, existsSync } = await import("node:fs");
  const src = readFileSync(new URL("../api/[...route].js", import.meta.url), "utf8");
  const targets = [...src.matchAll(/import\("\.\.\/server\/handlers\/([a-z-]+\.js)"\)/g)].map((m) => m[1]);
  assert.ok(targets.length >= 10);
  for (const t of targets) assert.ok(existsSync(new URL(t, dir)), t);
});
