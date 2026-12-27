import test from "node:test";
import assert from "node:assert/strict";
import { LANGS, SCENARIOS, FACTS, classifyTicket, detectLanguage, lintReply, draftSupportReply } from "../api/_lib/otp-support-kb.js";

test("every scenario has a reply in all six languages, and every referenced fact exists with a source", () => {
  for (const [id, s] of Object.entries(SCENARIOS)) {
    for (const l of LANGS) assert.ok(s.reply[l] && s.reply[l].length > 40, id + "/" + l);
    for (const f of s.facts) assert.ok(FACTS.find(x => x.id === f && x.source), id + " fact " + f);
    assert.ok(s.needs.length && s.allowed && s.escalate !== undefined && s.forbiddenUntil !== undefined);
  }
});
test("no template makes an unverified claim, invents an identifier, or contains a secret", () => {
  for (const [id, s] of Object.entries(SCENARIOS)) for (const l of LANGS) {
    const r = lintReply(s.reply[l], {}); assert.deepEqual(r.violations, [], id + "/" + l);
  }
});
test("lint blocks delivered/refunded/credited/fixed claims without evidence and allows them with it", () => {
  for (const bad of ["Your OTP was delivered successfully.", "تم استرداد المبلغ", "Your refund has been refunded", "Your wallet has been credited", "The issue has been fixed", "Возврат выполнен", "已退款"]) {
    assert.equal(lintReply(bad, {}).ok, false, bad);
  }
  assert.equal(lintReply("Your OTP was delivered successfully.", { delivered: true }).ok, true);
});
test("lint blocks an identifier that the caller did not supply", () => {
  assert.ok(lintReply("Your request ID: abc12345xyz is pending", {}).violations.includes("INVENTED_IDENTIFIER"));
  assert.equal(lintReply("Your request ID: abc12345xyz is pending", { requestId: "abc12345xyz" }).ok, true);
});
test("language detection across the six languages", () => {
  const cases = { ar: "الكود لم يصل إلى هاتفي", ru: "код не пришел на почту", zh: "我没收到验证码", es: "hola, no llegó el código a mi cuenta", de: "hallo, der code ist nicht angekommen und ich bitte um hilfe", en: "hello, my code did not arrive please help" };
  for (const [l, t] of Object.entries(cases)) assert.equal(detectLanguage(t), l, t);
});
test("classification of the required scenarios", () => {
  const cases = [["my OTP code didn't arrive on whatsapp", "otp_not_arrived"], ["دفعت 50 دولار والرصيد لم يضف", "paid_no_balance"], ["I was charged for a failed request", "charge_complaint"],
    ["I want a refund of my last top-up please", "refund_request"], ["I cannot log in, forgot my password", "cannot_login"], ["please send me an invoice for November", "invoice_request"],
    ["this is a scam, unacceptable service", "angry_customer"], ["I get 429 from the api endpoint", "technical_help"], ["ok", "incomplete_info"], ["Please delete my personal data (GDPR)", "data_protection"]];
  for (const [t, id] of cases) assert.equal(classifyTicket(t).scenario, id, t);
});
test("draft replies in the customer's language, is never marked sent, and flags human approval for money topics", () => {
  const d = draftSupportReply({ text: "دفعت ولم يضف الرصيد حتى الآن" });
  assert.equal(d.language, "ar"); assert.equal(d.status, "DRAFT_NOT_SENT"); assert.equal(d.requiresHumanApproval, true); assert.equal(d.lint.ok, true);
  assert.ok(d.factsUsed.every(f => f.source));
  const r = draftSupportReply({ text: "Ich möchte eine Rückerstattung bitte, danke" });
  assert.equal(r.scenario, "refund_request"); assert.equal(r.language, "de"); assert.match(r.reply, /nicht zusagen/);
  assert.doesNotMatch(r.reply, /wurde erstattet/);
});
test("refund and charge replies never promise an outcome", () => {
  for (const l of LANGS) for (const id of ["refund_request", "paid_no_balance"]) assert.equal(lintReply(SCENARIOS[id].reply[l], {}).ok, true);
});
import { guardModelDraft } from "../api/_lib/otp-support-kb.js";
test("guardModelDraft keeps a clean model draft, replaces one that claims an unverified refund", () => {
  const ok = guardModelDraft({ draft: "We will review your request and reply soon.", language: "en", ticketText: "my otp didn't arrive on whatsapp" });
  assert.equal(ok.draftSource, "model");
  const bad = guardModelDraft({ draft: "Good news, your money has been refunded.", language: "en", ticketText: "I want a refund of my top-up please" });
  assert.equal(bad.draftSource, "kb_fallback"); assert.ok(bad.blockedViolations.includes("UNVERIFIED_CLAIM_REFUNDED"));
  assert.equal(bad.kbRequiresHumanApproval, true); assert.doesNotMatch(bad.draft, /has been refunded/);
});
