import test from "node:test";
import assert from "node:assert/strict";
import { validateTaskCompletionVerification } from "../api/_lib/task-completion.js";

test("task completion requires an explicit verified attestation", () => {
  assert.deepEqual(validateTaskCompletionVerification(undefined), { ok: false, error: "VERIFIED_EVIDENCE_REQUIRED" });
  assert.deepEqual(validateTaskCompletionVerification({ verified: false, evidence: "checked result", source: "manual" }), { ok: false, error: "VERIFIED_EVIDENCE_REQUIRED" });
});

test("task completion rejects missing or malformed evidence", () => {
  assert.equal(validateTaskCompletionVerification({ verified: true, evidence: "short", source: "manual" }).error, "INVALID_VERIFICATION_EVIDENCE");
  assert.equal(validateTaskCompletionVerification({ verified: true, evidence: "A sufficiently detailed verified result.", source: "" }).error, "INVALID_VERIFICATION_EVIDENCE");
  assert.equal(validateTaskCompletionVerification({ verified: true, evidence: "x".repeat(2001), source: "manual" }).error, "INVALID_VERIFICATION_EVIDENCE");
});

test("task completion accepts bounded evidence and normalizes optional reference", () => {
  assert.deepEqual(validateTaskCompletionVerification({
    verified: true,
    evidence: "Compared the generated report with the source record and confirmed the requested result.",
    source: "owner_manual_review",
    reference: "preview-check-001"
  }), {
    ok: true,
    value: {
      evidence: "Compared the generated report with the source record and confirmed the requested result.",
      source: "owner_manual_review",
      reference: "preview-check-001"
    }
  });
});
