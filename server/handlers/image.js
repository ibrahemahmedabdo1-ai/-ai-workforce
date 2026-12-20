import { createHash, timingSafeEqual } from "node:crypto";
import { neon } from "../../api/_lib/neon-timed.js";
import { generateImage } from "../../api/_lib/image.js";

export const config = { maxDuration: 60 };
const sameSecret = (a, b) => timingSafeEqual(createHash("sha256").update(String(a)).digest(), createHash("sha256").update(String(b)).digest());
const clean = (value, max) => String(value ?? "").replace(/\u0000/g, "").slice(0, max).trim();

async function ownerContext(sql, companyId) {
  const owners = await sql`SELECT id FROM wf_users WHERE role='owner' AND status='active' ORDER BY created_at LIMIT 2`;
  if (owners.length !== 1) return { error: "OWNER_MAPPING_INVALID" };
  const ownerId = owners[0].id;
  const access = await sql`SELECT 1 FROM wf_companies c JOIN wf_memberships m ON m.company_id=c.id AND m.user_id=${ownerId} AND m.status='active' WHERE c.id=${companyId} AND c.status='active'`;
  if (!access.length) return { error: "COMPANY_ACCESS_DENIED" };
  return { ownerId };
}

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

  if (body.action === "employee.photo") {
    if (!process.env.WORKFORCE_DATABASE_URL) return res.status(503).json({ ok: false, error: "DATABASE_NOT_CONFIGURED" });
    const companyId = clean(body.companyId || "code-empire", 120);
    const agentId = clean(body.agentId, 160);
    if (!agentId) return res.status(400).json({ ok: false, error: "AGENT_REQUIRED" });
    try {
      const sql = neon(process.env.WORKFORCE_DATABASE_URL);
      const context = await ownerContext(sql, companyId);
      if (context.error) return res.status(context.error === "COMPANY_ACCESS_DENIED" ? 403 : 503).json({ ok: false, error: context.error });
      const rows = await sql`SELECT p.profile_json->>'photoUrl' AS photo_url FROM wf_agent_profiles p JOIN wf_agents a ON a.id=p.agent_id AND a.company_id=p.company_id WHERE p.agent_id=${agentId} AND p.company_id=${companyId} LIMIT 1`;
      if (!rows.length) return res.status(404).json({ ok: false, error: "EMPLOYEE_NOT_FOUND" });
      const photoUrl = String(rows[0].photo_url || "");
      if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(photoUrl)) return res.status(404).json({ ok: false, error: "PHOTO_NOT_FOUND" });
      return res.status(200).json({ ok: true, photoUrl });
    } catch {
      return res.status(500).json({ ok: false, error: "PHOTO_READ_FAILED" });
    }
  }

  if (body.action === "employee.missing") {
    if (!process.env.WORKFORCE_DATABASE_URL) return res.status(503).json({ ok: false, error: "DATABASE_NOT_CONFIGURED" });
    const companyId = clean(body.companyId || "code-empire", 120);
    try {
      const sql = neon(process.env.WORKFORCE_DATABASE_URL);
      const context = await ownerContext(sql, companyId);
      if (context.error) return res.status(context.error === "COMPANY_ACCESS_DENIED" ? 403 : 503).json({ ok: false, error: context.error });
      const rows = await sql`SELECT a.id,a.name,p.profile_json->>'photoUrl' AS photo_url FROM wf_agents a JOIN wf_agent_profiles p ON p.agent_id=a.id AND p.company_id=a.company_id WHERE a.company_id=${companyId} AND a.id IN ('ce-secretary','agent_otp_multilingual_support','ce-product','ce-backend','ce-uxr','ce-mobile','ce-eng-lead','ce-uiux') ORDER BY a.name`;
      const employees = rows.filter(row => {
        const photo = String(row.photo_url || "");
        return !photo || /^https:\/\/api\.dicebear\.com\//i.test(photo);
      }).map(row => ({ id: row.id, name: row.name }));
      return res.status(200).json({ ok: true, employees, total: employees.length });
    } catch {
      return res.status(500).json({ ok: false, error: "PHOTO_LIST_FAILED" });
    }
  }

  if (body.action === "employee.generate") {
    if (process.env.GEMINI_IMAGE_GENERATION_ENABLED !== "true") {
      return res.status(503).json({ ok: false, error: "IMAGE_GENERATION_DISABLED", message: "توليد الصور غير مفعّل حاليًا حتى لا يبدأ أي استهلاك أو تكلفة دون التأكد من حدود حساب Gemini." });
    }
    if (!process.env.WORKFORCE_DATABASE_URL) return res.status(503).json({ ok: false, error: "DATABASE_NOT_CONFIGURED" });
    const companyId = clean(body.companyId || "code-empire", 120);
    const agentId = clean(body.agentId, 160);
    if (!agentId) return res.status(400).json({ ok: false, error: "AGENT_REQUIRED" });
    try {
      const sql = neon(process.env.WORKFORCE_DATABASE_URL);
      const context = await ownerContext(sql, companyId);
      if (context.error) return res.status(context.error === "COMPANY_ACCESS_DENIED" ? 403 : 503).json({ ok: false, error: context.error });
      const rows = await sql`SELECT a.id,a.name,a.role,a.department,p.profile_json FROM wf_agents a JOIN wf_agent_profiles p ON p.agent_id=a.id AND p.company_id=a.company_id WHERE a.id=${agentId} AND a.company_id=${companyId} LIMIT 1`;
      if (!rows.length) return res.status(404).json({ ok: false, error: "EMPLOYEE_NOT_FOUND" });
      const employee = rows[0];
      const profile = employee.profile_json || {};
      const existing = String(profile.photoUrl || "");
      if (/^data:image\/(png|jpeg|webp);base64,/i.test(existing) && body.force !== true) {
        return res.status(200).json({ ok: true, alreadyExists: true, agentId });
      }
      const nationality = clean(profile.nationality || "غير محددة", 80);
      const gender = /female|أنثى|امرأة/i.test(String(profile.gender || "")) ? "adult woman" : "adult man";
      const prompt = [
        "Create exactly one photorealistic professional employee headshot, not an illustration or avatar.",
        "The subject is a fictional adult person, clearly age 27 to 38, suitable for a modern international technology company staff directory.",
        "Subject: " + gender + ". Fictional nationality/background: " + nationality + ".",
        "Employee name for internal continuity only: " + clean(employee.name, 100) + ". Job: " + clean(employee.role, 140) + ". Department: " + clean(employee.department, 100) + ".",
        "Natural human facial proportions, realistic skin texture, lifelike eyes, authentic studio photography, soft neutral office background, smart business-casual clothing, shoulders-up centered portrait, looking toward camera, friendly confident expression.",
        "Reflect the person's background respectfully and subtly without stereotypes, costume, flags, national symbols, caricature, or exaggerated ethnic traits.",
        "Square crop, consistent professional staff-directory framing, high detail, natural light. No text, no logo, no watermark, no frame, no collage.",
        "This is a fictional AI employee persona, not a depiction of a real identifiable person."
      ].join(" ");
      const generated = await generateImage({
        prompt,
        context: "Generate a consistent 1:1 staff-directory portrait for the AI Workforce platform. This image belongs to the employee profile identified by " + agentId + ". Keep it photorealistic, adult, professional, and culturally respectful."
      });
      if (!generated.ok) {
        const status = generated.kind === "quota" ? 429 : generated.kind === "config" || generated.kind === "disabled" ? 503 : generated.kind === "input" ? 400 : 502;
        return res.status(status).json({ ok: false, error: "IMAGE_GENERATION_FAILED", kind: generated.kind, message: generated.message });
      }
      if (generated.imageData.length > 2600000) return res.status(413).json({ ok: false, error: "IMAGE_TOO_LARGE", message: "الصورة الناتجة أكبر من الحد الآمن للحفظ داخل ملف الموظف." });
      const photoUrl = "data:" + generated.mimeType + ";base64," + generated.imageData;
      const saved = await sql`WITH updated AS (UPDATE wf_agent_profiles SET profile_json=jsonb_set(COALESCE(profile_json,'{}'::jsonb),'{photoUrl}',to_jsonb(${photoUrl}::text),true) || jsonb_build_object('photoSource','gemini-image','photoGeneratedAt',now()::text),updated_at=now() WHERE agent_id=${agentId} AND company_id=${companyId} RETURNING agent_id) INSERT INTO wf_audit_events(company_id,actor_id,actor_type,event_type,resource_type,resource_id,details) SELECT ${companyId},${context.ownerId},'owner','agent.photo.generated','agent',agent_id,jsonb_build_object('model',${generated.model}::text,'mimeType',${generated.mimeType}::text) FROM updated RETURNING resource_id`;
      if (!saved.length) return res.status(500).json({ ok: false, error: "PHOTO_SAVE_FAILED" });
      return res.status(200).json({ ok: true, saved: true, agentId, model: generated.model, mimeType: generated.mimeType });
    } catch {
      return res.status(500).json({ ok: false, error: "PHOTO_GENERATION_FAILED", message: "تعذر إنشاء الصورة أو حفظها داخل ملف الموظف." });
    }
  }

  const prompt = clean(body.prompt, 3000);
  const context = clean(body.context, 9000);
  if (!prompt) return res.status(400).json({ ok: false, error: "INVALID_PROMPT", message: "اكتب وصف الصورة أولاً." });
  const result = await generateImage({ prompt, context });
  if (!result.ok) return res.status(result.kind === "config" || result.kind === "disabled" ? 503 : result.kind === "quota" ? 429 : result.kind === "input" ? 400 : 502).json({ ok: false, error: "IMAGE_GENERATION_FAILED", kind: result.kind, message: result.message });
  return res.status(200).json({ ok: true, mimeType: result.mimeType, imageData: result.imageData, model: result.model });
}
