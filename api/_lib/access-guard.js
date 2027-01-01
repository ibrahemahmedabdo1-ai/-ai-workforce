// Brute-force protection for the access code, shared by every route that accepts it.
import { createHash, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";

export const LIMITS = { perIp: 5, global: 30 };
const digest = (v) => createHash("sha256").update(String(v)).digest();

// Vercel sets these itself, so a caller cannot forge them.
const clientIp = (req) =>
  String(req.headers["x-real-ip"] || req.headers["x-vercel-forwarded-for"] || "unknown").split(",")[0].trim();

// ip: failures from this address in 15 minutes. global: failures from everyone in 24 hours.
// trusted: this address signed in successfully in the last 30 days.
export const isBlocked = ({ ip, global, trusted }) => ip >= LIMITS.perIp || (global >= LIMITS.global && !trusted);

export function databaseStore(url) {
  const sql = neon(url);
  return {
    async stats(ipHash) {
      const [row] = await sql`SELECT
        (SELECT count(*)::int FROM wf_auth_attempts WHERE NOT ok AND ip_hash=${ipHash} AND created_at > now()-interval '15 minutes') AS ip,
        (SELECT count(*)::int FROM wf_auth_attempts WHERE NOT ok AND created_at > now()-interval '24 hours') AS global,
        EXISTS (SELECT 1 FROM wf_auth_attempts WHERE ok AND ip_hash=${ipHash} AND created_at > now()-interval '30 days') AS trusted`;
      return row;
    },
    async record(ipHash, ok) {
      if (ok) {
        // One success row per address per day is enough to keep it trusted.
        await sql`INSERT INTO wf_auth_attempts(ip_hash,ok) SELECT ${ipHash}, true WHERE NOT EXISTS
          (SELECT 1 FROM wf_auth_attempts WHERE ok AND ip_hash=${ipHash} AND created_at > now()-interval '1 day')`;
      } else await sql`INSERT INTO wf_auth_attempts(ip_hash,ok) VALUES(${ipHash},false)`;
    },
  };
}

// Returns true when it has already answered the request.
export async function guardAccessCode(req, res, { env = process.env, store } = {}) {
  const supplied = req.headers?.["x-workforce-access-code"];
  if (supplied === undefined || req.method === "OPTIONS" || !env.WORKFORCE_ACCESS_CODE) return false;
  const ok = timingSafeEqual(digest(supplied), digest(env.WORKFORCE_ACCESS_CODE));
  try {
    const attempts = store || (env.WORKFORCE_DATABASE_URL ? databaseStore(env.WORKFORCE_DATABASE_URL) : null);
    if (!attempts) return false;
    const ipHash = digest(clientIp(req)).toString("hex");
    if (isBlocked(await attempts.stats(ipHash))) {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Retry-After", "900");
      res.status(429).json({ ok: false, error: "TOO_MANY_ATTEMPTS", message: "محاولات كثيرة برمز خاطئ. حاول بعد 15 دقيقة." });
      return true;
    }
    await attempts.record(ipHash, ok);
  } catch (error) {
    // The handlers still check the code; a database outage must not lock the owner out.
    console.error("Access guard unavailable", error?.message);
  }
  return false;
}
