import { neon } from "@neondatabase/serverless";
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const ALLOWED_ORIGINS = new Set(["https://ai-workforce-free.vercel.app","http://localhost:3000","http://127.0.0.1:3000"]);
const COOKIE = "aw_session";
const SESSION_SECONDS = 60 * 60 * 24 * 7;
const emailOf = value => String(value || "").trim().toLowerCase();
export const parseCookies = header => Object.fromEntries(String(header || "").split(";").map(x => x.trim()).filter(Boolean).map(x => { const i=x.indexOf("="); return i<0?[x,""]: [x.slice(0,i),decodeURIComponent(x.slice(i+1))]; }));
export const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailOf(value)) && emailOf(value).length <= 254;
export const validPassword = value => typeof value === "string" && value.length >= 12 && value.length <= 128;
export async function hashPassword(password) {
  if (!validPassword(password)) throw new Error("PASSWORD_POLICY");
  const salt=randomBytes(16);
  const derived=await scrypt(password,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});
  return "scrypt$16384$8$1$"+salt.toString("hex")+"$"+Buffer.from(derived).toString("hex");
}
export async function verifyPassword(password, encoded) {
  try {
    const [kind,n,r,p,saltHex,hashHex]=String(encoded||"").split("$");
    if(kind!=="scrypt"||n!=="16384"||r!=="8"||p!=="1") return false;
    const expected=Buffer.from(hashHex,"hex"),salt=Buffer.from(saltHex,"hex");
    if(expected.length!==64||salt.length!==16) return false;
    const actual=Buffer.from(await scrypt(String(password||""),salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024}));
    return timingSafeEqual(actual,expected);
  } catch { return false; }
}
const hashToken = token => createHash("sha256").update(token).digest("hex");
const cookie = (token,maxAge=SESSION_SECONDS) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
function trustedOrigin(req) {\n  const origin=String(req.headers.origin||"");\n  if(!origin) return true;\n  if(ALLOWED_ORIGINS.has(origin)) return true;\n  try { const host=String(req.headers["x-forwarded-host"]||req.headers.host||"").split(",")[0].trim(); return !!host && new URL(origin).host===host; } catch { return false; }\n}\nfunction headers(req,res) {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Vary","Origin");
  const origin=String(req.headers.origin||"");
  if(trustedOrigin(req) && origin) res.setHeader("Access-Control-Allow-Origin",origin);
  res.setHeader("Access-Control-Allow-Credentials","true");
  res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type");
}
function jsonError(res,status,error,message) { return res.status(status).json({ok:false,error,message}); }
export default async function handler(req,res) {
  headers(req,res);
  const origin=String(req.headers.origin||"");
  if(req.method==="OPTIONS") return trustedOrigin(req)?res.status(204).end():res.status(403).end();
  if(req.method!=="POST") return jsonError(res,405,"METHOD_NOT_ALLOWED","استخدم POST فقط.");
  if(!trustedOrigin(req)) return jsonError(res,403,"ORIGIN_FORBIDDEN","المصدر غير مسموح.");
  if(!process.env.WORKFORCE_DATABASE_URL) return jsonError(res,503,"DATABASE_NOT_CONFIGURED","قاعدة حسابات المنصة غير مضبوطة.");
  const sql=neon(process.env.WORKFORCE_DATABASE_URL), body=req.body||{}, action=String(body.action||"");
  try {
    if(action==="status") {
      const count=await sql`SELECT count(*)::int AS count FROM wf_users`;
      return res.status(200).json({ok:true,ownerExists:Number(count[0]?.count)>0});
    }
    if(action==="setup-owner") {
      const supplied=String(body.setupToken||""), expected=String(process.env.WORKFORCE_OWNER_SETUP_TOKEN||"");
      const a=Buffer.from(supplied),b=Buffer.from(expected);
      if(!expected||a.length!==b.length||!timingSafeEqual(a,b)) return jsonError(res,401,"SETUP_TOKEN_INVALID","رمز التأسيس غير صحيح.");
      const count=await sql`SELECT count(*)::int AS count FROM wf_users`;
      if(Number(count[0]?.count)!==0) return jsonError(res,409,"OWNER_ALREADY_EXISTS","تم إنشاء حساب المالك بالفعل.");
      const email=emailOf(body.email),password=body.password;
      if(!validEmail(email)) return jsonError(res,400,"INVALID_EMAIL","أدخل بريداً إلكترونياً صحيحاً.");
      if(!validPassword(password)) return jsonError(res,400,"PASSWORD_POLICY","كلمة المرور يجب أن تكون من 12 إلى 128 حرفاً.");
      const id=randomUUID(), passwordHash=await hashPassword(password);
      await sql`INSERT INTO wf_users(id,email,password_hash,role,status,created_at) VALUES(${id},${email},${passwordHash},'owner','active',now())`;
      return res.status(201).json({ok:true,ownerCreated:true,message:"تم إنشاء حساب المالك. يمكنك تسجيل الدخول الآن."});
    }
    if(action==="login") {
      const email=emailOf(body.email),password=String(body.password||"");
      if(!validEmail(email)||!password) return jsonError(res,400,"INVALID_CREDENTIALS","البريد الإلكتروني أو كلمة المرور غير صحيحة.");
      const rows=await sql`SELECT id,email,password_hash,role,status FROM wf_users WHERE email=${email} LIMIT 1`;
      const user=rows[0];
      if(!user || user.status!=="active" || !(await verifyPassword(password,user.password_hash))) return jsonError(res,401,"INVALID_CREDENTIALS","البريد الإلكتروني أو كلمة المرور غير صحيحة.");
      const raw=randomBytes(32).toString("base64url"), tokenHash=hashToken(raw), id=randomUUID();
      await sql`INSERT INTO wf_sessions(id,user_id,token_hash,expires_at,created_at) VALUES(${id},${user.id},${tokenHash},now()+interval '7 days',now())`;
      res.setHeader("Set-Cookie",cookie(raw));
      return res.status(200).json({ok:true,user:{id:user.id,email:user.email,role:user.role}});
    }
    if(action==="me" || action==="logout" || action==="users.create") {
      const token=parseCookies(req.headers.cookie)[COOKIE]||"";
      if(!token) return jsonError(res,401,"UNAUTHENTICATED","سجل الدخول أولاً.");
      const rows=await sql`SELECT u.id,u.email,u.role,u.status,s.id AS session_id FROM wf_sessions s JOIN wf_users u ON u.id=s.user_id WHERE s.token_hash=${hashToken(token)} AND s.expires_at>now() AND u.status='active' LIMIT 1`;
      const user=rows[0];
      if(!user) { res.setHeader("Set-Cookie",cookie("",0)); return jsonError(res,401,"SESSION_EXPIRED","انتهت الجلسة. سجل الدخول مجدداً."); }
      if(action==="me") return res.status(200).json({ok:true,user:{id:user.id,email:user.email,role:user.role}});
      if(action==="logout") {
        await sql`DELETE FROM wf_sessions WHERE id=${user.session_id}`;
        res.setHeader("Set-Cookie",cookie("",0));
        return res.status(200).json({ok:true});
      }
      if(user.role!=="owner") return jsonError(res,403,"OWNER_REQUIRED","إنشاء الحسابات متاح للمالك فقط.");
      const email=emailOf(body.email),password=body.password,role=String(body.role||"support");
      if(!validEmail(email)) return jsonError(res,400,"INVALID_EMAIL","أدخل بريداً إلكترونياً صحيحاً.");
      if(!validPassword(password)) return jsonError(res,400,"PASSWORD_POLICY","كلمة المرور يجب أن تكون من 12 إلى 128 حرفاً.");
      if(!["admin","operator","support","viewer"].includes(role)) return jsonError(res,400,"INVALID_ROLE","الدور المطلوب غير مسموح.");
      const id=randomUUID(), passwordHash=await hashPassword(password);
      try { await sql`INSERT INTO wf_users(id,email,password_hash,role,status,created_at) VALUES(${id},${email},${passwordHash},${role},'active',now())`; }
      catch { return jsonError(res,409,"EMAIL_EXISTS","هذا البريد مسجل بالفعل."); }
      return res.status(201).json({ok:true,user:{id,email,role}});
    }
    return jsonError(res,400,"UNKNOWN_ACTION","العملية غير معروفة.");
  } catch (error) {
    return jsonError(res,500,"AUTH_STORAGE_ERROR","تعذر إكمال عملية الحساب. لم يتم تأكيدها.");
  }
}
