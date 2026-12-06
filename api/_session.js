import { createHash } from "node:crypto";
const COOKIE="aw_session";
export function readSessionToken(header) {
  const cookies=Object.fromEntries(String(header||"").split(";").map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf("=");return i<0?[x,""]:[x.slice(0,i),decodeURIComponent(x.slice(i+1))]}));
  return cookies[COOKIE]||"";
}
export async function getSessionUser(req, sql) {
  const token=readSessionToken(req.headers.cookie);
  if(!token) return null;
  const tokenHash=createHash("sha256").update(token).digest("hex");
  const rows=await sql`SELECT u.id,u.email,u.role,u.status,s.id AS session_id FROM wf_sessions s JOIN wf_users u ON u.id=s.user_id WHERE s.token_hash=${tokenHash} AND s.expires_at>now() AND u.status='active' LIMIT 1`;
  return rows[0]||null;
}
