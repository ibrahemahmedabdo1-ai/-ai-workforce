import test from "node:test";
import assert from "node:assert/strict";
import { pickAgent } from "../server/handlers/support-draft.js";

test("each kind of request goes to its employee", () => {
  assert.equal(pickAgent("reply", "ar", "", false), "e1");
  assert.equal(pickAgent("reply", "en", "", false), "e2");
  assert.equal(pickAgent("reply", "zh", "", false), "agent_otp_multilingual_support");
  assert.equal(pickAgent("triage", "ar", "", false), "e4");
  assert.equal(pickAgent("payment", "ar", "حولت فلوس", false), "e8");
  assert.equal(pickAgent("payment", "ar", "الرصيد ما اتضافش", false), "e9");
  assert.equal(pickAgent("delivery", "ar", "", false), "e5");
  assert.equal(pickAgent("delivery", "ar", "", true), "e7");
  assert.equal(pickAgent("delivery", "ar", "WhatsApp code not arriving", false), "e6");
});
