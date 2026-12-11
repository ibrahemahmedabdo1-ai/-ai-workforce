const MAX_FACTS = 8;
const MAX_TEXT = 4000;
function clean(value, max = MAX_TEXT) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
function parseJson(text) {
  const raw = clean(text, 16000).replace(/^\uFEFF/, "");
  const unfenced = raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  try { return JSON.parse(unfenced); } catch { return null; }
}
/** Only exact quotes from loaded knowledge files qualify as evidence. This never verifies live OTPProvider state. */
export function buildEvidenceEnvelope(rawAnswer, sourceDocs = []) {
  const parsed = parseJson(rawAnswer);
  const sources = new Map(sourceDocs.map((s) => [String(s.filename || ""), String(s.text || "")]));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { answer: clean(rawAnswer, 12000), verifiedFacts: [], evidence: [],
      unknowns: ["لم يُرجع النموذج صيغة الأدلة المطلوبة؛ جميع التفاصيل تظل غير متحققة."],
      recommendations: [], evidenceStatus: "unverified" };
  }
  const verifiedFacts = [], evidence = [];
  for (const item of Array.isArray(parsed.verifiedFacts) ? parsed.verifiedFacts.slice(0, MAX_FACTS * 2) : []) {
    const claim = clean(item?.claim, 500);
    const valid = (Array.isArray(item?.evidence) ? item.evidence : []).map((citation) => {
      const source = clean(citation?.source, 180), quote = clean(citation?.quote, 600);
      const text = sources.get(source);
      return text && quote.length >= 20 && text.includes(quote) ? { type: "knowledge_file_quote", source, quote } : null;
    }).filter(Boolean);
    if (claim && valid.length) { verifiedFacts.push({ claim, evidence: valid }); evidence.push(...valid); }
    if (verifiedFacts.length >= MAX_FACTS) break;
  }
  return {
    answer: clean(parsed.analysis, 6000), verifiedFacts, evidence,
    unknowns: (Array.isArray(parsed.unknowns) ? parsed.unknowns : []).map((x) => clean(x, 400)).filter(Boolean).slice(0, 10),
    recommendations: (Array.isArray(parsed.recommendations) ? parsed.recommendations : []).map((x) => clean(x, 500)).filter(Boolean).slice(0, 10),
    evidenceStatus: verifiedFacts.length ? "knowledge_files_only" : "no_verified_facts"
  };
}
