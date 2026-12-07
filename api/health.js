import { neon } from "@neondatabase/serverless";

const trustedOrigin = req => {
  const origin = String(req.headers.origin || "");
  if (!origin) return true;
  try {
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
    return !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
};

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");
  if (trustedOrigin(req) && req.headers.origin) {
    res.setHeader("Access-Control-Allow-Origin", String(req.headers.origin));
  }
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  }

  const checks = {
    modelConfigured: Boolean(process.env.GEMINI_API_KEY),
    accessConfigured: Boolean(process.env.WORKFORCE_ACCESS_CODE),
    saraDatabaseConnected: false,
    workforceDatabaseConnected: false
  };

  const probes = [];
  if (process.env.DATABASE_URL) {
    probes.push(
      neon(process.env.DATABASE_URL)`SELECT 1`
        .then(() => { checks.saraDatabaseConnected = true; })
        .catch(() => {})
    );
  }
  if (process.env.WORKFORCE_DATABASE_URL) {
    probes.push(
      neon(process.env.WORKFORCE_DATABASE_URL)`SELECT 1`
        .then(() => { checks.workforceDatabaseConnected = true; })
        .catch(() => {})
    );
  }
  await Promise.all(probes);

  const ready = Object.values(checks).every(Boolean);
  return res.status(200).json({
    ok: true,
    service: "AI Workforce API",
    mode: ready ? "ai-ready" : "setup-required",
    checks,
    provider: "Google Gemini",
    model: process.env.GEMINI_MODEL || "gemini-3.8-flash"
  });
}
