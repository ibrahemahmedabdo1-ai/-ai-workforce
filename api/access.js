import { createHash, timingSafeEqual } from "node:crypto";

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });

  const expected = String(process.env.WORKFORCE_ACCESS_CODE || "");
  const supplied = String(req.headers["x-workforce-access-code"] || "");
  if (!expected) return res.status(503).json({ ok: false, error: "ACCESS_CODE_NOT_CONFIGURED", message: "إعداد رمز الدخول غير موجود على الخادم." });

  const expectedHash = createHash("sha256").update(expected).digest();
  const suppliedHash = createHash("sha256").update(supplied).digest();
  const valid = supplied.length === expected.length && timingSafeEqual(expectedHash, suppliedHash);
  if (!valid) return res.status(401).json({ ok: false, error: "INVALID_ACCESS_CODE", message: "رمز PIN غير صحيح." });
  return res.status(200).json({ ok: true });
}
