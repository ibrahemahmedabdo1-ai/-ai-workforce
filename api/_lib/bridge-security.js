import { createHmac, timingSafeEqual } from "node:crypto";

function base32(value) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = String(value || "").toUpperCase().replace(/=+$/g, "").replace(/\s+/g, "");
  if (!clean || !/^[A-Z2-7]+$/.test(clean)) return null;
  let bits = 0, buffer = 0; const out = [];
  for (const char of clean) {
    const n = alphabet.indexOf(char); if (n < 0) return null;
    buffer = (buffer << 5) | n; bits += 5;
    if (bits >= 8) { bits -= 8; out.push((buffer >>> bits) & 255); }
  }
  return Buffer.from(out);
}
export function totpCode(secret, counter) {
  const key = base32(secret); if (!key || !Number.isSafeInteger(counter) || counter < 0) return null;
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", key).update(msg).digest();
  const offset = digest[digest.length - 1] & 15;
  const binary = ((digest[offset] & 127) << 24) | ((digest[offset + 1] & 255) << 16) | ((digest[offset + 2] & 255) << 8) | (digest[offset + 3] & 255);
  return String(binary % 1_000_000).padStart(6, "0");
}
export function verifyTotp(secret, token, now = Date.now()) {
  if (typeof token !== "string" || !/^\d{6}$/.test(token) || !base32(secret)) return false;
  const counter = Math.floor(now / 30_000);
  for (let drift = -1; drift <= 1; drift++) {
    const expected = totpCode(secret, counter + drift);
    const a = Buffer.from(expected || ""), b = Buffer.from(token);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}
export function signBridgeDecision(secret, id, decision, actorRef, timestamp) {
  return createHmac("sha256", secret).update([id, decision, actorRef, timestamp].join(".")).digest("hex");
}
export function signBridgeList(secret, timestamp) {
  return createHmac("sha256", secret).update(["GET", "requests", timestamp].join(".")).digest("hex");
}
