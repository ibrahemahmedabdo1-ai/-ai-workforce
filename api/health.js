const ALLOWED_ORIGINS = new Set([
  "https://ai-workforce-free.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");
  const origin = String(req.headers.origin || "");
  if (ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  }

  const checks = {
    saraDatabaseConfigured: Boolean(process.env.DATABASE_URL),
    workforceDatabaseConfigured: Boolean(process.env.WORKFORCE_DATABASE_URL),
    modelConfigured: Boolean(process.env.GEMINI_API_KEY)
  };
  const configurationReady = Object.values(checks).every(Boolean);

  return res.status(200).json({
    ok: true,
    service: "ai-workforce-api",
    mode: configurationReady ? "configuration-ready" : "configuration-incomplete",
    checks,
    note: "Configuration presence only; database connectivity and model responses are not tested by this endpoint."
  });
}
