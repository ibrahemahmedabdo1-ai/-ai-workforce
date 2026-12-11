import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const src = fs.readFileSync(path.join(__dirname, "..", "web", "avatar.js"), "utf8");
const ctx = { window: {} };
vm.runInNewContext(src, ctx);
const url = ctx.window.AWAvatar.url;
const decode = (u) => decodeURIComponent(u.split(",").slice(1).join(","));

test("a stored https or raster data-URL portrait is used as is", () => {
  assert.equal(url({ name: "x", profile_json: { photoUrl: "https://example.com/a.webp" } }), "https://example.com/a.webp");
  const d = "data:image/webp;base64,AAAA";
  assert.equal(url({ name: "x", profile_json: { photoUrl: d } }), d);
});

test("employees without a photo get an initials placeholder, never a drawn cartoon face", () => {
  for (const name of ["داليا", "رامي", "فرح", "نورهان", "Unknown Person"]) {
    const out = url({ name, profile_json: { gender: "أنثى", nationality: "مصر" } });
    assert.match(out, /^data:image\/svg\+xml/);
    const svg = decode(out);
    assert.ok(!/<ellipse|<circle|<path/.test(svg), `${name}: placeholder must not draw a face/body`);
    assert.ok(/<text[^>]*>[^<]+<\/text>/.test(svg), `${name}: must show initials`);
  }
});

test("source no longer contains the cartoon generator", () => {
  assert.ok(!/hairShape|skin=\[|shirt=\[/.test(src));
});

test("invalid portrait values (javascript:, http:, malformed data URL) are rejected", () => {
  for (const bad of ["javascript:alert(1)", "http://insecure.example/a.png", "data:text/html;base64,PGgxPg==", "data:image/webp;base64"]) {
    const out = url({ name: "فرح", profile_json: { photoUrl: bad } });
    assert.ok(out.startsWith("data:image/svg+xml"), bad);
    assert.ok(!out.includes("javascript"), bad);
  }
});

test("initials are XML-escaped", () => {
  const svg = decode(url({ name: "<b>x" }));
  assert.ok(!svg.includes("<b>"));
});
