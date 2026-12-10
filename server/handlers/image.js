import { createHash, timingSafeEqual } from "node:crypto";
import { generateImage } from "../../api/_lib/image.js";

export const config = { maxDuration: 60 };
const sameSecret = (a, b) => timingSafeEqual(createHash("sha256").update(String(a)).digest(), createHash("sha256").update(String(b)).digest());
const clean = (value, max) => String(value ?? "").replace(/\u0000/g, "").slice(0, max).trim();

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Workforce-Access-Code");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  const expected = process.env.WORKFORCE_ACCESS_CODE;
  const code = String(req.headers["x-workforce-access-code"] || "");
  if (!expected || !code || !sameSecret(code, expected)) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const prompt = clean(body.prompt, 3000);
  const context = clean(body.context, 9000);
  if (!prompt) return res.status(400).json({ ok: false, error: "INVALID_PROMPT", message: "اكتب وصف الصورة أولاً." });
  const result = await generateImage({ prompt, context });
  if (!result.ok) return res.status(result.kind === "config" ? 503 : result.kind === "quota" ? 429 : result.kind === "input" ? 400 : 502).json({ ok: false, error: "IMAGE_GENERATION_FAILED", kind: result.kind, message: result.message });
  return res.status(200).json({ ok: true, mimeType: result.mimeType, imageData: result.imageData, model: result.model });
}
