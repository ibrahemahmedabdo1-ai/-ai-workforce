import { neon } from "@neondatabase/serverless";
import { createHash, randomUUID } from "node:crypto";
import { getSessionUser } from "./_session.js";
const trustedOrigin=req=>{const origin=String(req.headers.origin||"");if(!origin||["https://ai-workforce-free.vercel.app","http://localhost:3000","http://127.0.0.1:3000"].includes(origin))return true;try{const host=String(req.headers["x-forwarded-host"]||req.headers.host||"").split(",")[0].trim();return !!host&&new URL(origin).host===host}catch{return false}};\nconst sensitiveInput=/(api[_ -]?key|secret|password|bearer\s|authorization|cookie|private key|otp\s*(?:code|pin)|verification\s*code)/i;
const sendAudit=(sql,company,actor,event,resource,id,details={})=>sql`INSERT INTO wf_audit_events(company_id,actor_id,actor_type,event_type,resource_type,resource_id,details) VALUES(${company},${actor},'user',${event},${resource},${id},${JSON.stringify(details)}::jsonb)`;
export default async function handler(req,res){
 const allowedOrigins=new Set(["https://ai-workforce-free.vercel.app","http://localhost:3000","http://127.0.0.1:3000"]);
 res.setHeader("Cache-Control","no-store");res.setHeader("Vary","Origin");
 const origin=String(req.headers.origin||"");if(trustedOrigin(req)&&origin)res.setHeader("Access-Control-Allow-Origin",origin);
 res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");res.setHeader("Access-Control-Allow-Headers","Content-Type");res.setHeader("Access-Control-Allow-Credentials","true");
 if(req.method==="OPTIONS")return trustedOrigin(req)?res.status(204).end():res.status(403).end();if(req.method!=="POST")return res.status(405).json({ok:false,error:"METHOD_NOT_ALLOWED"});
 if(!process.env.WORKFORCE_DATABASE_URL)return res.status(503).json({ok:false,error:"DATABASE_NOT_CONFIGURED"});
 const company="otpprovider";const sql=neon(process.env.WORKFORCE_DATABASE_URL);const b=req.body||{};
 let user;try{user=await getSessionUser(req,sql)}catch{return res.status(503).json({ok:false,error:"AUTH_STORAGE_UNAVAILABLE"})}
 if(!user)return res.status(401).json({ok:false,error:"UNAUTHENTICATED"});
 const owner=user.id;
 const writeActions=["task.create","task.update","task.run","approval.request"];
 if(writeActions.includes(b.action)&&!["owner","admin","operator"].includes(user.role))return res.status(403).json({ok:false,error:"INSUFFICIENT_ROLE"});
 if(b.action==="approval.decide"&&!["owner","admin"].includes(user.role))return res.status(403).json({ok:false,error:"OWNER_OR_ADMIN_REQUIRED"});
 try{
  if(b.action==="bootstrap"){
   const [companyRows,agents,tasks,approvals,runs,audit]=await Promise.all([
    sql`SELECT id,name,status FROM wf_companies WHERE id=${company}`,
    sql`SELECT id,name,role,department,status,autonomy_level FROM wf_agents WHERE company_id=${company} ORDER BY id`,
    sql`SELECT * FROM wf_tasks WHERE company_id=${company} ORDER BY created_at DESC LIMIT 100`,
    sql`SELECT * FROM wf_approvals WHERE company_id=${company} ORDER BY created_at DESC LIMIT 100`,
    sql`SELECT id,task_id,agent_id,status,created_at,finished_at FROM wf_runs WHERE company_id=${company} ORDER BY created_at DESC LIMIT 30`,
    sql`SELECT id,event_type,resource_type,resource_id,details,created_at FROM wf_audit_events WHERE company_id=${company} ORDER BY created_at DESC LIMIT 100`
   ]);
   return res.status(200).json({ok:true,company:companyRows[0]||null,agents,tasks,approvals,runs,audit});
  }
  if(b.action==="task.create"){
   const title=String(b.title||"").trim(),agentId=String(b.agentId||"");
   if(!title||title.length>240)return res.status(400).json({ok:false,error:"INVALID_TASK"});
   if(sensitiveInput.test(title+" "+String(b.description||""))||/(?:otp|verification|access)\s*(?:code|pin)[^\n]{0,30}\b\\d{4,8}\b/i.test(title+" "+String(b.description||"")))return res.status(400).json({ok:false,error:"SENSITIVE_INPUT_BLOCKED",message:"لا ترسل كلمات مرور أو مفاتيح أو رموز OTP أو بيانات عملاء حقيقية. استخدم بيانات اختبار منقحة."});
   const agent=agentId?await sql`SELECT id FROM wf_agents WHERE id=${agentId} AND company_id=${company}`:[];
   if(agentId&&!agent.length)return res.status(400).json({ok:false,error:"INVALID_AGENT"});
   const id=randomUUID();const rows=await sql`INSERT INTO wf_tasks(id,company_id,agent_id,title,description,priority,status,created_by,due_at) VALUES(${id},${company},${agentId||null},${title},${String(b.description||"").slice(0,4000)},${String(b.priority||"normal")},'queued',${owner},${b.dueAt?new Date(b.dueAt):null}) RETURNING *`;
   await sendAudit(sql,company,owner,"task.created","task",id,{title});return res.status(201).json({ok:true,task:rows[0]});
  }
  if(b.action==="task.update"){
   const id=String(b.id||""),status=String(b.status||"");if(!id||!["queued","in_progress","review","completed","blocked","cancelled"].includes(status))return res.status(400).json({ok:false,error:"INVALID_UPDATE"});
   const rows=await sql`UPDATE wf_tasks SET status=${status},updated_at=now() WHERE id=${id} AND company_id=${company} RETURNING *`;
   if(rows[0])await sendAudit(sql,company,owner,"task.updated","task",id,{status});return res.status(200).json({ok:true,task:rows[0]||null});
  }
  if(b.action==="task.run"){
   if(!process.env.GEMINI_API_KEY)return res.status(503).json({ok:false,error:"AI_NOT_CONFIGURED"});
   const id=String(b.id||"");const rows=await sql`SELECT t.*,a.name AS agent_name,a.role AS agent_role,a.instructions AS agent_instructions FROM wf_tasks t LEFT JOIN wf_agents a ON a.id=t.agent_id AND a.company_id=t.company_id WHERE t.id=${id} AND t.company_id=${company}`;
   const task=rows[0];if(!task)return res.status(404).json({ok:false,error:"TASK_NOT_FOUND"});
   if(task.status!=="queued")return res.status(409).json({ok:false,error:"TASK_NOT_QUEUED",message:"لا يمكن تشغيل المهمة مرتين. أعدها إلى حالة الانتظار أولاً إذا لزم."});
   const runId=randomUUID();await sql`INSERT INTO wf_runs(id,company_id,task_id,agent_id,status,input,started_at) VALUES(${runId},${company},${id},${task.agent_id||null},'running',${JSON.stringify({title:task.title,description:task.description})}::jsonb,now())`;
   await sql`UPDATE wf_tasks SET status='in_progress',updated_at=now() WHERE id=${id}`;
   const prompt=["أنت موظف ذكاء اصطناعي متخصص ضمن AI Workforce.","حلل المهمة وقدّم مسودة وخطوات قابلة للتحقق فقط.","لا تنفذ أي إجراء خارجي أو مالي أو أمني أو تعديل بيانات.","لا تدّع الوصول إلى أنظمة خارجية أو نجاح شيء لم يحدث.","أي إجراء حساس يتطلب موافقة المالك وتكامل أداة منفصل.","في OTPProvider لا يعتبر Accepted دليلاً على التسليم؛ يلزم إيصال موثوق، ويجب منع الخصم المكرر.","الموظف: "+(task.agent_name||"مساعد عام")+" — "+(task.agent_role||"محلل")+"\nتعليمات الدور: "+(task.agent_instructions||"حلل المهمة بوضوح.")+"\nعنوان المهمة: "+task.title+"\nالتفاصيل: "+task.description].join("\n");
   try{
    const model=process.env.GEMINI_MODEL||"gemini-3.8-flash";
    const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(process.env.GEMINI_API_KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{temperature:.35,maxOutputTokens:1800}})});
    const data=await response.json();if(!response.ok)throw new Error(data.error?.message||"MODEL_ERROR");
    const answer=(data.candidates||[]).flatMap(c=>c.content?.parts||[]).map(p=>p.text||"").join("\n").trim();if(!answer)throw new Error("EMPTY_MODEL_RESPONSE");
    const output={answer,model,execution:"analysis_only"};
    await sql`UPDATE wf_runs SET status='completed',output=${JSON.stringify(output)}::jsonb,evidence=${JSON.stringify([{type:"gemini_response",model,at:new Date().toISOString()}])}::jsonb,finished_at=now() WHERE id=${runId}`;
    await sql`UPDATE wf_tasks SET status='review',updated_at=now() WHERE id=${id}`;await sendAudit(sql,company,owner,"task.run.completed","run",runId,{taskId:id,model});
    return res.status(200).json({ok:true,runId,taskId:id,answer,model,execution:"analysis_only"});
   }catch(err){
    await sql`UPDATE wf_runs SET status='failed',error=${String(err.message||"MODEL_ERROR").slice(0,500)},finished_at=now() WHERE id=${runId}`;
    await sql`UPDATE wf_tasks SET status='blocked',updated_at=now() WHERE id=${id}`;await sendAudit(sql,company,owner,"task.run.failed","run",runId,{taskId:id});
    return res.status(502).json({ok:false,error:"AGENT_RUN_FAILED",message:"فشل تشغيل المهمة؛ راجع الحصة أو إعداد النموذج."});
   }
  }
  if(b.action==="approval.request"){
   if(b.taskId){const linked=await sql`SELECT id FROM wf_tasks WHERE id=${String(b.taskId)} AND company_id=${company}`;if(!linked.length)return res.status(400).json({ok:false,error:"INVALID_TASK"});}
   const actionType=String(b.actionType||"").slice(0,100),reason=String(b.reason||"").trim();if(!actionType||!reason)return res.status(400).json({ok:false,error:"INVALID_APPROVAL"});
   const id=randomUUID();const rows=await sql`INSERT INTO wf_approvals(id,company_id,task_id,requested_by,action_type,action_payload,reason) VALUES(${id},${company},${b.taskId||null},${owner},${actionType},${JSON.stringify(b.payload||{})}::jsonb,${reason}) RETURNING *`;
   await sendAudit(sql,company,owner,"approval.requested","approval",id,{actionType});return res.status(201).json({ok:true,approval:rows[0]});
  }
  if(b.action==="approval.decide"){
   const id=String(b.id||""),status=String(b.status||"");if(!id||!["approved","rejected"].includes(status))return res.status(400).json({ok:false,error:"INVALID_DECISION"});
   const rows=await sql`UPDATE wf_approvals SET status=${status},decided_by=${owner},decided_at=now() WHERE id=${id} AND company_id=${company} AND status='pending' RETURNING *`;
   if(rows[0])await sendAudit(sql,company,owner,"approval.decided","approval",id,{status,execution:"not_executed"});
   return res.status(200).json({ok:true,approval:rows[0]||null,execution:"approval_only_no_external_action"});
  }
  return res.status(400).json({ok:false,error:"UNKNOWN_ACTION"});
 }catch(e){return res.status(500).json({ok:false,error:"WORKFORCE_STORAGE_ERROR",message:"تعذر حفظ بيانات المهمة أو سجل التدقيق."});}
}
