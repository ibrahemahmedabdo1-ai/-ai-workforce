// Refuses to persist text that looks like a credential. Deliberately narrow: it matches secret-shaped values, not the mere word "password".
const PATTERNS = [
  /\b(?:api[_ -]?key|secret|passwd|password|token|bearer|access[_ -]?code|pin)\s*(?:[:=]|is|هو|هي)\s*["']?[A-Za-z0-9_\-./+=]{6,}/i,
  /(?:كلمة\s*(?:المرور|السر)|الرقم\s*السري|رمز\s*الدخول)\s*(?:[:=]|هي|هو)\s*\S{4,}/,
  /\bAIza[0-9A-Za-z_-]{20,}\b/, /\bsk-[A-Za-z0-9_-]{20,}\b/, /\bgh[pousr]_[A-Za-z0-9]{30,}\b/, /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/,
  /postgres(?:ql)?:\/\/[^\s:@]+:[^\s@]+@/i, /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:\d[ -]?){13,19}\b/
];
export function looksLikeSecret(text) {
  const t = String(text || "");
  for (const re of PATTERNS) if (re.test(t)) {
    if (re.source.startsWith("\\b(?:\\d[ -]?)")) { const digits = (t.match(re)[0].match(/\d/g) || []).join(""); if (!luhn(digits)) continue; }
    return true;
  }
  return false;
}
function luhn(d) { if (d.length < 13 || d.length > 19) return false; let s = 0, alt = false; for (let i = d.length - 1; i >= 0; i--) { let n = +d[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } s += n; alt = !alt; } return s % 10 === 0; }
