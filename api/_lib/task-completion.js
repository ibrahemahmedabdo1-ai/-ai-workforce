export function validateTaskCompletionVerification(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) || input.verified !== true) {
    return { ok: false, error: "VERIFIED_EVIDENCE_REQUIRED" };
  }
  const evidence = String(input.evidence || "").trim();
  const source = String(input.source || "").trim();
  const reference = String(input.reference || "").trim();
  if (evidence.length < 12 || evidence.length > 2000 || source.length < 2 || source.length > 120 || reference.length > 500) {
    return { ok: false, error: "INVALID_VERIFICATION_EVIDENCE" };
  }
  return { ok: true, value: { evidence, source, reference: reference || null } };
}
