import { DEFAULT_PRIMARY_MODEL } from "./_lib/gemini.js";

import { DEFAULT_PRIMARY_MODEL } from "./_lib/gemini.js";

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  return res.status(200).json({
    ok: true,
    service: "AI Workforce API",
    mode: process.env.GEMINI_API_KEY ? "ai-ready" : "setup-required",
    provider: "Google Gemini",
    model: process.env.GEMINI_MODEL || DEFAULT_PRIMARY_MODEL
  });
}
