import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

// Regression: PostgreSQL cannot infer the type of a bound parameter passed straight into jsonb_build_object(...)
// (SQLSTATE 42P18). Tests that inline literals through psql never see it, but Neon sends real parameters, so every
// reviewer pass failed at the save step. Every parameter inside jsonb_build_object must carry an explicit cast.
test("no untyped bound parameter inside jsonb_build_object in any handler", () => {
  const dir = new URL("../server/handlers/", import.meta.url);
  const offenders = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".js"))) {
    const src = readFileSync(new URL(f, dir), "utf8");
    for (const m of src.matchAll(/jsonb_build_object\(/g)) {
      let depth = 1, i = m.index + m[0].length; const start = i;
      while (i < src.length && depth > 0) { if (src[i] === "(") depth++; else if (src[i] === ")") depth--; i++; }
      const body = src.slice(start, i - 1);
      for (const p of body.matchAll(/\$\{(?:[^{}]|\{[^{}]*\})*\}(::\w+)?/g)) {
        const before = body.slice(Math.max(0, p.index - 4), p.index);
        if (!p[1] && !/(<>|=)\s*$/.test(before)) offenders.push(`${f}: ${p[0].slice(0, 50)}`);   // a comparison with a typed column is inferable
      }
    }
  }
  assert.deepEqual(offenders, []);
});
