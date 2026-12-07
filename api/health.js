import { neon } from "@neondatabase/serverless";

async function databaseCheck(url) {
  if (!url) return false;
  try {
    const rows = await neon(url)`SELECT 1 AS ok`;
    return Number(rows[0]?.ok) === 1;
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  }

  const [saraDatabaseConnected, workforceDatabaseConnected] = await Promise.all([
    databaseCheck(process.env.DATABASE_URL),
    databaseCheck(process.env.WORKFORCE_DATABASE_URL)
  ]);
  const checks = {
    saraDatabaseConfigured: Boolean(process.env.DATABASE_URL),
    saraDatabaseConnected,
    workforceDatabaseConfigured: Boolean(process.env.WORKFORCE_DATABASE_URL),
    workforceDatabaseConnected,
    modelConfigured: Boolean(process.env.GEMINI_API_KEY),
    browserModelFallbackAvailable: true
  };
  const databasesReady = saraDatabaseConnected && workforceDatabaseConnected;
  return res.status(databasesReady ? 200 : 503).json({
    ok: databasesReady,
    service: "ai-workforce-api",
    mode: databasesReady ? (checks.modelConfigured ? "ready" : "ready-with-browser-model-fallback") : "database-connection-failed",
    checks,
    note: "Database connectivity is tested with SELECT 1. The browser model fallback requires the user to sign in to Puter and may be subject to its usage limits or charges."
  });
}
