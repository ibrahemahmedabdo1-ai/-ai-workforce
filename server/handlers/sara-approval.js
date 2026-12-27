import { neon } from "../../api/_lib/neon-timed.js";
import { looksLikeSecret } from "../../api/_lib/secret-guard.js";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";

const send = (res, status, body) => res.status(status).json(body);
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Workforce-Access-Code");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return send(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED" });

  const code = String(req.headers["x-workforce-access-code"] || "");
  const expected = String(process.env.WORKFORCE_ACCESS_CODE || "");
  if (!expected || code.length !== expected.length || !timingSafeEqual(createHash("sha256").update(code).digest(), createHash("sha256").update(expected).digest()))
    return send(res, 401, { ok: false, error: "UNAUTHORIZED" });
  if (!process.env.WORKFORCE_DATABASE_URL) return send(res, 503, { ok: false, error: "DATABASE_NOT_CONFIGURED" });

  const sql = neon(process.env.WORKFORCE_DATABASE_URL);
  const body = req.body || {};
  try {
    const owners = await sql`SELECT id FROM wf_users WHERE role='owner' AND status='active' ORDER BY created_at ASC LIMIT 2`;
    if (owners.length !== 1) return send(res, 503, { ok: false, error: "OWNER_MAPPING_INVALID" });
    const owner = owners[0].id;
    const companyId = String(body.companyId || "code-empire");
    const memberships = await sql`SELECT c.id FROM wf_companies c JOIN wf_memberships m ON m.company_id=c.id AND m.user_id=${owner} AND m.status='active' AND m.membership_role='owner' WHERE c.id=${companyId} AND c.status='active' LIMIT 1`;
    if (!memberships.length) return send(res, 403, { ok: false, error: "COMPANY_ACCESS_DENIED" });

    if (body.action === "list") {
      const rows = await sql`SELECT id, company_id, action_payload, status, reason, created_at, decided_at FROM wf_approvals WHERE company_id=${companyId} AND requested_by=${owner} AND action_type='sara.proposal' ORDER BY created_at DESC LIMIT 50`;
      return send(res, 200, { ok: true, approvals: rows });
    }

    if (body.action === "create") {
      const p = body.proposal || {};
      const allowed = ["personal_task","personal_event","memory_add","company_task","task_status","employee_status","company_create","project_create","agent_create"];
      if (!allowed.includes(String(p.type))) return send(res, 400, { ok: false, error: "INVALID_PROPOSAL" });
      const id = randomUUID();
      const reason = String(p.title || p.content || p.name || p.type).slice(0, 300);
      const rows = await sql`INSERT INTO wf_approvals(id,company_id,requested_by,action_type,action_payload,reason,status) VALUES(${id},${companyId},${owner},'sara.proposal',${JSON.stringify(p)}::jsonb,${reason},'pending') RETURNING id,company_id,action_payload,status,reason,created_at`;
      return send(res, 201, { ok: true, approval: rows[0] });
    }

    if (body.action === "execute") {
      const id = String(body.id || "");
      if (!id) return send(res, 400, { ok: false, error: "APPROVAL_ID_REQUIRED" });
      // A single conditional UPDATE is the execution lock: concurrent clicks can only claim it once.
      const claimed = await sql`UPDATE wf_approvals SET status='executing',decided_by=${owner},decided_at=now() WHERE id=${id} AND company_id=${companyId} AND requested_by=${owner} AND action_type='sara.proposal' AND status='pending' RETURNING action_payload`;
      if (!claimed.length) return send(res, 409, { ok: false, error: "APPROVAL_NOT_PENDING", message: "هذا الطلب تمت معالجته بالفعل أو لم يعد معلقًا." });
      const p = claimed[0].action_payload || {};
      try {
        let result = null;
        if (["personal_task","personal_event","memory_add"].includes(p.type)) {
          if (!process.env.DATABASE_URL) throw new Error("PERSONAL_DATABASE_NOT_CONFIGURED");
          const personal = neon(process.env.DATABASE_URL);
          const personalOwner = createHash("sha256").update(code).digest("hex");
          if (p.type === "personal_task") {
            const title=String(p.title||"").trim(); if(!title||title.length>240) throw new Error("INVALID_TITLE");
            const rows=await personal`INSERT INTO sara_tasks(id,owner_id,title,details,priority,status,due_at) VALUES(${randomUUID()},${personalOwner},${title},${String(p.details||"").slice(0,3000)},${String(p.priority||"عادية")},'مفتوحة',${p.dueAt?new Date(p.dueAt):null}) RETURNING *`;
            result={task:rows[0]};
          } else if (p.type === "personal_event") {
            const title=String(p.title||"").trim(), start=new Date(p.startsAt);
            if(!title||title.length>240||!Number.isFinite(start.getTime())) throw new Error("INVALID_EVENT");
            const rows=await personal`INSERT INTO sara_events(id,owner_id,title,details,starts_at,ends_at,kind) VALUES(${randomUUID()},${personalOwner},${title},${String(p.details||"").slice(0,3000)},${start},${p.endsAt?new Date(p.endsAt):null},${String(p.kind||"موعد").slice(0,60)}) RETURNING *`;
            result={event:rows[0]};
          } else {
            const content=String(p.content||"").trim(); if(!content||content.length>2000||looksLikeSecret(content)) throw new Error("INVALID_MEMORY");
            const rows=await personal`INSERT INTO sara_memory(owner_id,category,content) VALUES(${personalOwner},${String(p.category||"معلومة").slice(0,60)},${content}) RETURNING id,category,content,created_at`;
            result={memory:rows[0]};
          }
        } else if (p.type === "company_task") {
          const title=String(p.title||"").trim(), agentId=String(p.agentId||"");
          const agent=await sql`SELECT id,project_id FROM wf_agents WHERE id=${agentId} AND company_id=${companyId}`;
          if(!title||title.length>240||!agent.length) throw new Error("INVALID_COMPANY_TASK");
          const rows=await sql`INSERT INTO wf_tasks(id,company_id,agent_id,title,description,priority,status,created_by,due_at,project_id) VALUES(${randomUUID()},${companyId},${agentId},${title},${String(p.description||"").slice(0,4000)},${["normal","high","urgent"].includes(p.priority)?p.priority:"normal"},'queued',${owner},${p.dueAt?new Date(p.dueAt):null},${agent[0].project_id}) RETURNING id,title,status`;
          result={task:rows[0]};
        } else if (p.type === "task_status") {
          const rows=await sql`UPDATE wf_tasks SET status=${String(p.status)} ,updated_at=now() WHERE id=${String(p.taskId)} AND company_id=${companyId} AND status IN ('queued','in_progress','review','blocked','completed','cancelled') AND ${String(p.status)} IN ('queued','in_progress','review','blocked','completed','cancelled') RETURNING id,status`;
          if(!rows.length) throw new Error("TASK_NOT_FOUND_OR_INVALID_STATUS");
          result={task:rows[0]};
        } else if (p.type === "employee_status") {
          const rows=await sql`UPDATE wf_agents SET status=${String(p.status)},updated_at=now() WHERE id=${String(p.agentId)} AND company_id=${companyId} AND ${String(p.status)} IN ('active','configured','suspended') RETURNING id,name,status`;
          if(!rows.length) throw new Error("AGENT_NOT_FOUND_OR_INVALID_STATUS");
          result={agent:rows[0]};
        } else if (p.type === "company_create") {
          const name=String(p.name||"").trim(); if(!name||name.length>120) throw new Error("INVALID_COMPANY");
          const id="company_"+randomUUID();
          const parent=String(p.parentCompanyId||"");
          if(parent){const ok=await sql`SELECT id FROM wf_companies WHERE id=${parent} AND status='active' AND EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=wf_companies.id AND m.user_id=${owner} AND m.status='active' AND m.membership_role='owner')`;if(!ok.length)throw new Error("INVALID_PARENT_COMPANY");}
          const rows=await sql`INSERT INTO wf_companies(id,name,status,created_by,parent_company_id) VALUES(${id},${name},'active',${owner},${parent||null}) RETURNING id,name,status`;
          await sql`INSERT INTO wf_memberships(company_id,user_id,membership_role,status) VALUES(${id},${owner},'owner','active') ON CONFLICT DO NOTHING`;
          result={company:rows[0]};
        } else if (p.type === "project_create") {
          const name=String(p.name||"").trim();if(!name||name.length>120)throw new Error("INVALID_PROJECT");
          const rows=await sql`INSERT INTO wf_projects(id,company_id,name,description,status,created_by) VALUES(${"proj_"+randomUUID()},${companyId},${name},${String(p.description||"").slice(0,2000)},'active',${owner}) RETURNING id,name,status`;
          result={project:rows[0]};
        } else if (p.type === "agent_create") {
          const name=String(p.name||"").trim(),role=String(p.role||"").trim(),department=String(p.department||"").trim(),instructions=String(p.instructions||"").trim(),projectId=String(p.projectId||"");
          const project=await sql`SELECT id FROM wf_projects WHERE id=${projectId} AND company_id=${companyId} AND status='active'`;
          if(!name||!role||!department||!instructions||!project.length)throw new Error("INVALID_AGENT");
          const agentId="agent_"+randomUUID();
          const rows=await sql`INSERT INTO wf_agents(id,company_id,name,role,department,instructions,status,autonomy_level,project_id,created_by) VALUES(${agentId},${companyId},${name.slice(0,100)},${role.slice(0,120)},${department.slice(0,100)},${instructions.slice(0,12000)},'configured','draft_only',${projectId},${owner}) RETURNING id,name,role,status`;
          const profile={nationality:String(p.nationality||"").slice(0,80),profileDisclaimer:"شخصية افتراضية لوكيل ذكاء اصطناعي؛ ليست موظفًا بشريًا."};
          await sql`INSERT INTO wf_agent_profiles(agent_id,company_id,profile_type,profile_json) VALUES(${agentId},${companyId},'synthetic_ai_persona',${JSON.stringify(profile)}::jsonb)`;
          result={agent:rows[0]};
        } else throw new Error("UNSUPPORTED_PROPOSAL");
        await sql`UPDATE wf_approvals SET status='executed' WHERE id=${id} AND company_id=${companyId} AND status='executing'`;
        return send(res, 200, { ok: true, executed: true, result });
      } catch (error) {
        await sql`UPDATE wf_approvals SET status='failed' WHERE id=${id} AND company_id=${companyId} AND status='executing'`;
        return send(res, 409, { ok: false, error: "PROPOSAL_EXECUTION_FAILED", message: String(error.message || "تعذر التنفيذ").slice(0,180) });
      }
    }
    return send(res, 400, { ok: false, error: "UNKNOWN_ACTION" });
  } catch (error) {
    return send(res, 500, { ok: false, error: "APPROVAL_STORAGE_ERROR", message: "تعذر حفظ أو تنفيذ طلب سارة." });
  }
}
