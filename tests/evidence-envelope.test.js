import test from "node:test";
import assert from "node:assert/strict";
import { buildEvidenceEnvelope } from "../api/_lib/evidence-envelope.js";

test("accepts only exact quotes from loaded knowledge files", () => {
  const sourceDocs = [{ filename: "policy.md", text: "Customer sending remains disabled until delivery and billing proof are verified." }];
  const result = buildEvidenceEnvelope(JSON.stringify({
    analysis: "Sending remains gated.",
    verifiedFacts: [
      { claim: "Sending is disabled.", evidence: [{ source: "policy.md", quote: "Customer sending remains disabled until delivery and billing proof are verified." }] },
      { claim: "99.9% delivery.", evidence: [{ source: "policy.md", quote: "Delivery success is 99.9%." }] }
    ],
    unknowns: ["No live provider health snapshot."], recommendations: ["Keep customer sending disabled."]
  }), sourceDocs);
  assert.equal(result.verifiedFacts.length, 1);
  assert.equal(result.evidenceStatus, "knowledge_files_only");
  assert.equal(result.evidence[0].source, "policy.md");
});

test("marks free-form model output unverified", () => {
  const result = buildEvidenceEnvelope("Provider health is 99.9% and latency is 300ms.", []);
  assert.equal(result.verifiedFacts.length, 0);
  assert.equal(result.evidenceStatus, "unverified");
  assert.match(result.unknowns[0], /غير متحققة/);
});

test("does not verify quotes from files that were not loaded", () => {
  const result = buildEvidenceEnvelope(JSON.stringify({
    analysis: "Check the source.",
    verifiedFacts: [{ claim: "A fact", evidence: [{ source: "secret.csv", quote: "This exact quote does not exist in loaded context." }] }]
  }), []);
  assert.equal(result.verifiedFacts.length, 0);
  assert.equal(result.evidenceStatus, "no_verified_facts");
});
