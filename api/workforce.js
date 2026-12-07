import { neon } from "@neondatabase/serverless";
import { createHash, randomUUID } from "node:crypto";
import { getSessionUser } from "./_session.js";
const trustedOrigin=req=>{const origin=String(req.headers.origin||"");if(!origin||["https://ai-workforce-free.vercel.app","http://localhost:3000","http://127.0.0.1:3000"].includes(origin))return true;try{const host=String(req.headers["x-forwarded-host"]||req.headers.host||"").split(",")[0].trim();return !!host&&new URL(origin).host===host}catch{return false}};
const sensitiveInput=/(api[_ -]?key|secret|password|bearer\s|authorization|cookie|private key|otp\s*(?:code|pin)|verification\s*code)/i;
const TEAM_DEFAULTS=[
 ["عمر","مدير التشغيل","الإدارة","تنسيق التشغيل وتوزيع الأولويات ومراجعة التقارير."],
 ["ليلى","دعم عربي أول","الدعم","صياغة ردود دعم عربية ومتابعة الحالات المفتوحة."],
 ["كريم","دعم عربي ثانٍ","الدعم","تحليل استفسارات العملاء وتجهيز مسودات الردود."],
 ["Emma","English Support","الدعم","Prepare English support replies and case summaries."],
 ["نور","متابعة التذاكر","الدعم","تصنيف التذاكر وتحديد الأولوية والمتابعة."],
 ["أحمد","تشغيل OTP","التشغيل","تحليل حالات تشغيل OTP دون إرسال رموز أو تنفيذ معاملات."],
 ["مريم","WhatsApp والموردون","التشغيل","متابعة حالة قنوات وموردي WhatsApp وإعداد تقارير."],
 ["يوسف","فشل التسليم","التشغيل","تحليل أسباب الفشل واقتراح خطوات معالجة آمنة."],
 ["سارة المالية","المدفوعات","المالية","مراجعة سجلات الدفع وتجهيز ملخصات دون تحريك أموال."],
 ["محمود","المحافظ والفواتير","المالية","مطابقة أرصدة وفواتير تجريبية وإعداد مسودات."],
 ["جنى","متابعة العملاء","الدعم","إعداد خطط متابعة العملاء وتلخيص المحادثات."],
 ["زياد","مراقبة النظام","المراقبة والأمن","مراجعة مؤشرات الصحة والتنبيهات المتاحة."],
 ["خالد","الأمن والاحتيال","المراقبة والأمن","تحليل إشارات المخاطر ورفع توصيات للمراجعة."],
 ["دينا","الجودة والاختبارات","الجودة والنمو","إعداد حالات اختبار ومراجعة جودة المخرجات."],
 ["مصطفى","المراجعة المالية","المالية","مراجعة التقارير المالية واكتشاف التناقضات."],
 ["ملك","التسويق والمبيعات","الجودة والنمو","إعداد أفكار تسويقية ومسودات محتوى ومتابعة فرص."],
 ["هدى","الموارد البشرية","الإدارة","إدارة ملفات الفريق والحضور والإجازات وتقييم الأداء؛ لا تتخذ قرارات توظيف أو جزاءات دون موافقة المالك."],
 ["يوسف القانوني","الامتثال والسياسات","الحوكمة","مراجعة مسودات السياسات والعقود والخصوصية ورصد نقاط تحتاج مراجعة محامٍ."],
 ["ريم","المطابقة المالية","المالية","مطابقة الدفعات والمحافظ والفواتير والاستردادات واكتشاف الفروق دون تحريك أموال."],
 ["آدم","تكاملات API","الهندسة","تحليل وثائق API واختبار التكاملات في بيئة تطوير دون تغيير الإنتاج."],
 ["علي","DevOps والموثوقية","الهندسة","مراقبة التوافر والسجلات والنسخ الاحتياطي والحوادث؛ لا ينشر أو يغير الإنتاج دون موافقة."],
 ["نادين","تحليل البيانات","التحليلات","إعداد مؤشرات الأداء والتكلفة والربحية وجودة التسليم اعتماداً على البيانات المسجلة فقط."]
];
const sendAudit=(sql,company,actor,event,resource,id,details={})=>sql`INSERT INTO wf_audit_events(company_id,actor_id,actor_type,event_type,resource_type,resource_id,details) VALUES(${company},${actor},'user',${event},${resource},${id},${JSON.stringify(details)}::jsonb)`;
async function generateGeminiWithFallback(contents,generationConfig){
 const primary=process.env.GEMINI_MODEL||"gemini-3.8-flash";
 const models=[...new Set([primary,"gemini-3.6-flash","gemini-3.5-flash-lite"])];
 let lastError=null;
 for(let mi=0;mi<models.length;mi++){
  const model=models[mi],attempts=mi===0?2:1;
  for(let attempt=0;attempt<attempts;attempt++){
   try{
    const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(process.env.GEMINI_API_KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents,generationConfig})});
    const data=await response.json().catch(()=>({}));
    if(response.ok)return {data,model};
    const status=response.status;lastError=Object.assign(new Error(String(data.error?.message||"MODEL_ERROR")),{status,model});
    if([401,403,400].includes(status))throw lastError;
    if([429,500,502,503,504,529].includes(status)&&attempt+1<attempts){await new Promise(resolve=>setTimeout(resolve,700*(attempt+1)));continue;}
    break;
   }catch(error){if(error.status)throw error;lastError=error;if(attempt+1<attempts){await new Promise(resolve=>setTimeout(resolve,700*(attempt+1)));continue;}break;}
  }
 }
 throw lastError||new Error("MODEL_UNAVAILABLE");
}

export default async function handler(req,res){
 const allowedOrigins=new Set(["https://ai-workforce-free.vercel.app","http://localhost:3000","http://127.0.0.1:3000"]);
 res.setHeader("Cache-Control","no-store");res.setHeader("Vary","Origin");
 const origin=String(req.headers.origin||"");if(trustedOrigin(req)&&origin)res.setHeader("Access-Control-Allow-Origin",origin);
 res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");res.setHeader("Access-Control-Allow-Headers","Content-Type");res.setHeader("Access-Control-Allow-Credentials","true");
 if(req.method==="OPTIONS")return trustedOrigin(req)?res.status(204).end():res.status(403).end();if(req.method!=="POST")return res.status(405).json({ok:false,error:"METHOD_NOT_ALLOWED"});
 if(!process.env.WORKFORCE_DATABASE_URL)return res.status(503).json({ok:false,error:"DATABASE_NOT_CONFIGURED"});
 const sql=neon(process.env.WORKFORCE_DATABASE_URL);const b=req.body||{};let company=String(b.companyId||"");
 let user;try{user=await getSessionUser(req,sql)}catch{return res.status(503).json({ok:false,error:"AUTH_STORAGE_UNAVAILABLE"})}
 if(!user)return res.status(401).json({ok:false,error:"UNAUTHENTICATED"});
 const owner=user.id;
 if(b.action==="company.create"){
  if(user.role!=="owner")return res.status(403).json({ok:false,error:"OWNER_REQUIRED"});
  const name=String(b.name||"").trim();if(!name||name.length>120)return res.status(400).json({ok:false,error:"INVALID_COMPANY"});
  const id="co_"+randomUUID();await sql`INSERT INTO wf_companies(id,name,created_by) VALUES(${id},${name},${owner})`;
  await sql`INSERT INTO wf_memberships(company_id,user_id,membership_role) VALUES(${id},${owner},'owner')`;
  const defaults=TEAM_DEFAULTS;
  for(const [name,role,department,instructions] of defaults){const agentId="ag_"+randomUUID();await sql`INSERT INTO wf_agents(id,company_id,name,role,department,instructions,created_by) VALUES(${agentId},${id},${name},${role},${department},${instructions},${owner})`;}
  await sendAudit(sql,id,owner,"company.created","company",id,{name});
  return res.status(201).json({ok:true,company:{id,name}});
 }
 if(b.action==="bootstrap"&&!company){
  const memberships=await sql`SELECT c.id,c.name,c.status,m.membership_role FROM wf_memberships m JOIN wf_companies c ON c.id=m.company_id WHERE m.user_id=${owner} AND m.status='active' AND c.status='active' ORDER BY c.created_at`;
  if(!memberships.length)return res.status(200).json({ok:true,company:null,companies:[],projects:[],agents:[],tasks:[],approvals:[],runs:[],audit:[],shifts:[],attendance:[],reports:[],files:[]});
  company=memberships[0].id;
 }
 if(!company)return res.status(400).json({ok:false,error:"COMPANY_REQUIRED"});
 const memberships=await sql`SELECT membership_role FROM wf_memberships WHERE company_id=${company} AND user_id=${owner} AND status='active' LIMIT 1`;
 if(!memberships.length)return res.status(403).json({ok:false,error:"COMPANY_ACCESS_DENIED"});
 const membershipRole=memberships[0].membership_role;
 const writeActions=["task.create","task.update","task.run","approval.request","agent.chat","meeting.create","meeting.update","meeting.run"];
 if(writeActions.includes(b.action)&&(!["owner","admin","operator"].includes(user.role)||!["owner","admin","operator"].includes(membershipRole)))return res.status(403).json({ok:false,error:"INSUFFICIENT_ROLE"});
 if(b.action==="approval.decide"&&!["owner","admin"].includes(user.role))return res.status(403).json({ok:false,error:"OWNER_OR_ADMIN_REQUIRED"});
 try{
  if(b.action==="bootstrap"){
   if(["owner","admin"].includes(membershipRole)){
    const existing=await sql`SELECT count(*)::int AS total FROM wf_agents WHERE company_id=${company}`;
    if(Number(existing[0]?.total||0)===0){
     const seedLock=await sql`INSERT INTO wf_team_seed_markers(company_id) VALUES(${company}) ON CONFLICT(company_id) DO NOTHING RETURNING company_id`;
     if(seedLock.length){
     const defaults=TEAM_DEFAULTS;
     for(const [name,role,department,instructions] of defaults){const agentId="ag_"+randomUUID();await sql`INSERT INTO wf_agents(id,company_id,name,role,department,instructions,created_by) VALUES(${agentId},${company},${name},${role},${department},${instructions},${owner})`;}
     await sendAudit(sql,company,owner,"team.seeded","team",company,{count:defaults.length});
     }
    }
   }
   if(["owner","admin"].includes(membershipRole)){
    const extras=TEAM_DEFAULTS.slice(16);
    const present=await sql`SELECT role FROM wf_agents WHERE company_id=${company}`;
    const roles=new Set(present.map(row=>row.role));
    let added=0;
    for(const [name,role,department,instructions] of extras){
     if(roles.has(role))continue;
     const agentId="ag_"+randomUUID();
     await sql`INSERT INTO wf_agents(id,company_id,name,role,department,instructions,created_by) VALUES(${agentId},${company},${name},${role},${department},${instructions},${owner})`;
     roles.add(role);added++;
    }
    if(added)await sendAudit(sql,company,owner,"team.specialists_synced","team",company,{added});
   }
   await sql`CREATE TABLE IF NOT EXISTS wf_notifications(id text PRIMARY KEY,company_id text NOT NULL,agent_id text NOT NULL,notification_type text NOT NULL,reference_date date NOT NULL,message text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),read_at timestamptz,UNIQUE(company_id,agent_id,notification_type,reference_date))`;
   const [companyRows,companies,projects,agents,tasks,approvals,runs,audit,shifts,attendance,reports,files,meetings]=await Promise.all([
    sql`SELECT id,name,status FROM wf_companies WHERE id=${company}`,
    sql`SELECT c.id,c.name,c.status,m.membership_role FROM wf_memberships m JOIN wf_companies c ON c.id=m.company_id WHERE m.user_id=${owner} AND m.status='active' ORDER BY c.created_at`,
    sql`SELECT id,name,description,status FROM wf_projects WHERE company_id=${company} ORDER BY created_at`,
    sql`SELECT id,name,role,department,instructions,status,autonomy_level,project_id FROM wf_agents WHERE company_id=${company} ORDER BY created_at`,
    sql`SELECT * FROM wf_tasks WHERE company_id=${company} ORDER BY created_at DESC LIMIT 100`,
    sql`SELECT * FROM wf_approvals WHERE company_id=${company} ORDER BY created_at DESC LIMIT 100`,
    sql`SELECT id,task_id,agent_id,status,output,error,created_at,finished_at FROM wf_runs WHERE company_id=${company} ORDER BY created_at DESC LIMIT 50`,
    sql`SELECT id,event_type,resource_type,resource_id,details,created_at FROM wf_audit_events WHERE company_id=${company} ORDER BY created_at DESC LIMIT 100`,
    sql`SELECT * FROM wf_shifts WHERE company_id=${company} ORDER BY weekday,start_time`,
    sql`SELECT * FROM wf_attendance WHERE company_id=${company} ORDER BY check_in DESC LIMIT 100`,
    sql`SELECT * FROM wf_daily_reports WHERE company_id=${company} ORDER BY report_date DESC,submitted_at DESC LIMIT 100`,
    sql`SELECT id,project_id,agent_id,filename,mime_type,size_bytes,uploaded_by,created_at FROM wf_knowledge_files WHERE company_id=${company} ORDER BY created_at DESC LIMIT 100`,
    sql`SELECT * FROM wf_meetings WHERE company_id=${company} ORDER BY starts_at DESC LIMIT 50`,
    sql`SELECT id,agent_id,notification_type,reference_date,message,created_at,read_at FROM wf_notifications WHERE company_id=${company} ORDER BY created_at DESC LIMIT 100`
   ]);
   return res.status(200).json({ok:true,company:companyRows[0]||null,companies,projects,agents,tasks,approvals,runs,audit,shifts,attendance,reports,files,meetings,notifications});
  }
      if(b.action==="agent.history"){
   const agentId=String(b.agentId||"");
   const valid=await sql`SELECT id FROM wf_agents WHERE id=${agentId} AND company_id=${company}`;
   if(!valid.length)return res.status(404).json({ok:false,error:"AGENT_NOT_FOUND"});
   const messages=await sql`SELECT sender_type,content,created_at FROM wf_agent_messages WHERE company_id=${company} AND agent_id=${agentId} ORDER BY created_at DESC LIMIT 100`;
   return res.status(200).json({ok:true,messages:messages.reverse()});
  }
  if(b.action==="agent.chat"){
   if(!process.env.GEMINI_API_KEY)return res.status(503).json({ok:false,error:"AI_NOT_CONFIGURED",message:"مفتاح Gemini غير مضبوط على الخادم."});
   const agentId=String(b.agentId||""),message=String(b.message||"").trim();
   if(!agentId||!message||message.length>6000||sensitiveInput.test(message))return res.status(400).json({ok:false,error:"INVALID_CHAT_MESSAGE",message:"تحقق من الرسالة ولا ترسل كلمات مرور أو مفاتيح أو رموز تحقق."});
   const agents=await sql`SELECT id,name,role,department,instructions,status FROM wf_agents WHERE id=${agentId} AND company_id=${company} LIMIT 1`;const agent=agents[0];
   if(!agent||agent.status!=="active")return res.status(404).json({ok:false,error:"AGENT_NOT_AVAILABLE"});
   await sql`INSERT INTO wf_agent_messages(company_id,agent_id,sender_type,content) VALUES(${company},${agentId},'user',${message})`;
   const history=await sql`SELECT sender_type,content FROM wf_agent_messages WHERE company_id=${company} AND agent_id=${agentId} ORDER BY created_at DESC LIMIT 14`;
   const knowledge=await sql`SELECT filename,mime_type,content_base64,size_bytes FROM wf_knowledge_files WHERE company_id=${company} AND (agent_id=${agentId} OR (agent_id IS NULL AND project_id=(SELECT project_id FROM wf_agents WHERE id=${agentId} AND company_id=${company}))) ORDER BY created_at DESC LIMIT 4`;
   const textKnowledge=knowledge.filter(f=>["text/plain","text/markdown","text/csv","application/json"].includes(f.mime_type)).map(f=>"\n"+f.filename+":\n"+Buffer.from(f.content_base64,"base64").toString("utf8").slice(0,7000)).join("\n").slice(0,18000);
   const parts=[{text:"أنت موظف متخصص داخل AI Workforce. تحدث مع المستخدم مباشرة باللهجة العربية المناسبة، واحتفظ بدورك وتعليماتك. لا تدّع تنفيذ إجراء لم يحدث. لا تنفذ معاملات مالية أو رسائل OTP أو تغييرات خارجية. قدّم تحليلاً ومخرجات ومسودات قابلة للمراجعة.\nاسمك: "+agent.name+"\nالدور: "+agent.role+"\nالقسم: "+agent.department+"\nتعليمات المالك: "+agent.instructions+"\nملفات المعرفة النصية المخصصة لك:"+textKnowledge+"\nالمحادثة السابقة: "+JSON.stringify(history.reverse())+"\nرسالة المستخدم: "+message}];
   for(const f of knowledge){if(["application/pdf","image/jpeg","image/png","image/webp"].includes(f.mime_type)&&f.size_bytes<=1800000)parts.push({inline_data:{mime_type:f.mime_type,data:f.content_base64}});}
   try{const model=process.env.GEMINI_MODEL||"gemini-3.8-flash";const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(process.env.GEMINI_API_KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:[{role:"user",parts}],generationConfig:{temperature:.55,maxOutputTokens:1400}})});const data=await response.json();if(!response.ok)throw new Error(data.error?.message||"MODEL_ERROR");const answer=(data.candidates||[]).flatMap(c=>c.content?.parts||[]).map(p=>p.text||"").join("\n").trim();if(!answer)throw new Error("EMPTY_RESPONSE");await sql`INSERT INTO wf_agent_messages(company_id,agent_id,sender_type,content) VALUES(${company},${agentId},'assistant',${answer})`;await sendAudit(sql,company,owner,"agent.chat","agent",agentId,{model});return res.status(200).json({ok:true,agent:{id:agent.id,name:agent.name,role:agent.role},answer,model});}catch(e){return res.status(502).json({ok:false,error:"AGENT_CHAT_FAILED",message:"تعذر الحصول على رد الموظف. تحقق من إعداد Gemini والحصة المتاحة."});}
  }
  if(b.action==="meeting.create"){
   if(!["owner","admin"].includes(membershipRole))return res.status(403).json({ok:false,error:"ADMIN_REQUIRED"});
   const title=String(b.title||"").trim(),agenda=String(b.agenda||"").slice(0,4000),startsAt=new Date(b.startsAt);let ids=Array.isArray(b.agentIds)?[...new Set(b.agentIds.map(String))].slice(0,20):[];
   if(!title||title.length>180||!Number.isFinite(startsAt.getTime())||startsAt.getTime()<Date.now()-60000)return res.status(400).json({ok:false,error:"INVALID_MEETING"});
   if(ids.length){const valid=await sql`SELECT id FROM wf_agents WHERE company_id=${company} AND id=ANY(${ids}) AND status='active'`;if(valid.length!==ids.length)return res.status(400).json({ok:false,error:"INVALID_PARTICIPANTS"});}
   const id="mt_"+randomUUID();const rows=await sql`INSERT INTO wf_meetings(id,company_id,title,agenda,starts_at,ends_at,participant_agent_ids,created_by) VALUES(${id},${company},${title},${agenda},${startsAt},${b.endsAt?new Date(b.endsAt):null},${JSON.stringify(ids)}::jsonb,${owner}) RETURNING *`;await sendAudit(sql,company,owner,"meeting.created","meeting",id,{title,participants:ids.length});return res.status(201).json({ok:true,meeting:rows[0]});
  }
    if(b.action==="meeting.run"){
   if(!process.env.GEMINI_API_KEY)return res.status(503).json({ok:false,error:"AI_NOT_CONFIGURED"});
   const id=String(b.id||"");const rows=await sql`SELECT * FROM wf_meetings WHERE id=${id} AND company_id=${company} LIMIT 1`;const meeting=rows[0];if(!meeting)return res.status(404).json({ok:false,error:"MEETING_NOT_FOUND"});
   if(meeting.status==="cancelled")return res.status(409).json({ok:false,error:"MEETING_CANCELLED"});
   const ids=Array.isArray(meeting.participant_agent_ids)?meeting.participant_agent_ids:[];
   const participants=ids.length?await sql`SELECT id,name,role,department,instructions FROM wf_agents WHERE company_id=${company} AND id=ANY(${ids}) AND status='active'`:[];
   if(!participants.length)return res.status(400).json({ok:false,error:"NO_MEETING_PARTICIPANTS"});
   const prompt="أنت منسق اجتماع AI Workforce. أنشئ محضر اجتماع محاكاة تعاوني واضح، بحيث يقدم كل موظف مشارك رأيه من منظور دوره ثم يرد المنسق بقرارات ومهام مقترحة. لا تدّع أن أشخاصاً حقيقيين حضروا؛ المشاركون وكلاء ذكاء اصطناعي. لا تعتمد أرقاماً أو وقائع غير موجودة. لا تنفذ معاملات خارجية أو مالية أو رسائل OTP.\nعنوان الاجتماع: "+meeting.title+"\nجدول الأعمال: "+meeting.agenda+"\nالمشاركون: "+JSON.stringify(participants)+"\nاكتب: مساهمة مختصرة لكل مشارك، نقاط الاتفاق والاختلاف، القرارات المقترحة، المهام التالية والموظف المسؤول عنها.";
   try{const model=process.env.GEMINI_MODEL||"gemini-3.8-flash";const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(process.env.GEMINI_API_KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{temperature:.45,maxOutputTokens:2200}})});const data=await response.json();if(!response.ok)throw new Error(data.error?.message||"MODEL_ERROR");const summary=(data.candidates||[]).flatMap(c=>c.content?.parts||[]).map(p=>p.text||"").join("\n").trim();if(!summary)throw new Error("EMPTY_RESPONSE");const updated=await sql`UPDATE wf_meetings SET status='completed',summary=${summary},updated_at=now() WHERE id=${id} AND company_id=${company} RETURNING *`;await sendAudit(sql,company,owner,"meeting.completed","meeting",id,{participants:participants.length,model});return res.status(200).json({ok:true,meeting:updated[0],summary,model,meetingMode:"ai_roundtable_simulation"});}catch(e){return res.status(502).json({ok:false,error:"MEETING_RUN_FAILED",message:"تعذر إعداد محضر الاجتماع. تحقق من إعداد Gemini."});}
  }
  if(b.action==="meeting.update"){
   if(!["owner","admin"].includes(membershipRole))return res.status(403).json({ok:false,error:"ADMIN_REQUIRED"});
   const id=String(b.id||""),status=String(b.status||""),summary=String(b.summary||"").slice(0,6000);if(!id||!["scheduled","in_progress","completed","cancelled"].includes(status))return res.status(400).json({ok:false,error:"INVALID_MEETING_UPDATE"});
   const rows=await sql`UPDATE wf_meetings SET status=${status},summary=${summary},updated_at=now() WHERE id=${id} AND company_id=${company} RETURNING *`;return res.status(200).json({ok:true,meeting:rows[0]||null});
  }

  if(b.action==="company.member.add"){
   if(user.role!=="owner"||membershipRole!=="owner")return res.status(403).json({ok:false,error:"OWNER_REQUIRED"});
   const email=String(b.email||"").trim().toLowerCase(),role=String(b.role||"operator");
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!["admin","operator","support","viewer"].includes(role))return res.status(400).json({ok:false,error:"INVALID_MEMBER"});
   const target=await sql`SELECT id,email FROM wf_users WHERE email=${email} AND status='active' LIMIT 1`;
   if(!target.length)return res.status(404).json({ok:false,error:"USER_NOT_FOUND",message:"أنشئ حساب المستخدم أولاً من إدارة الحسابات."});
   await sql`INSERT INTO wf_memberships(company_id,user_id,membership_role) VALUES(${company},${target[0].id},${role}) ON CONFLICT(company_id,user_id) DO UPDATE SET membership_role=EXCLUDED.membership_role,status='active'`;
   await sendAudit(sql,company,owner,"company.member.added","membership",target[0].id,{email,role});
   return res.status(200).json({ok:true,member:{email,role}});
  }
  if(b.action==="project.create"){
   if(!["owner","admin"].includes(membershipRole))return res.status(403).json({ok:false,error:"ADMIN_REQUIRED"});
   const name=String(b.name||"").trim();if(!name||name.length>120)return res.status(400).json({ok:false,error:"INVALID_PROJECT"});
   const id="pr_"+randomUUID();const rows=await sql`INSERT INTO wf_projects(id,company_id,name,description,created_by) VALUES(${id},${company},${name},${String(b.description||"").slice(0,2000)},${owner}) RETURNING *`;
   await sendAudit(sql,company,owner,"project.created","project",id,{name});return res.status(201).json({ok:true,project:rows[0]});
  }
  if(b.action==="agent.create"){
   if(!["owner","admin"].includes(membershipRole))return res.status(403).json({ok:false,error:"ADMIN_REQUIRED"});
   const name=String(b.name||"").trim(),role=String(b.role||"").trim();if(!name||!role||name.length>100||role.length>160)return res.status(400).json({ok:false,error:"INVALID_AGENT"});
   const id="ag_"+randomUUID(),projectId=String(b.projectId||"")||null;
   if(projectId&&!((await sql`SELECT id FROM wf_projects WHERE id=${projectId} AND company_id=${company}`).length))return res.status(400).json({ok:false,error:"INVALID_PROJECT"});
   const rows=await sql`INSERT INTO wf_agents(id,company_id,project_id,name,role,department,instructions,created_by) VALUES(${id},${company},${projectId},${name},${role},${String(b.department||"").slice(0,100)},${String(b.instructions||"").slice(0,6000)},${owner}) RETURNING *`;
   await sendAudit(sql,company,owner,"agent.created","agent",id,{name,role});return res.status(201).json({ok:true,agent:rows[0]});
  }
  if(b.action==="agent.update"){
   if(!["owner","admin"].includes(membershipRole))return res.status(403).json({ok:false,error:"ADMIN_REQUIRED"});
   const id=String(b.id||""),name=String(b.name||"").trim(),role=String(b.role||"").trim(),status=String(b.status||"active");
   if(!id||!name||!role||!["active","paused","disabled"].includes(status))return res.status(400).json({ok:false,error:"INVALID_AGENT"});
   const rows=await sql`UPDATE wf_agents SET name=${name},role=${role},department=${String(b.department||"").slice(0,100)},instructions=${String(b.instructions||"").slice(0,6000)},status=${status},project_id=${String(b.projectId||"")||null},updated_at=now() WHERE id=${id} AND company_id=${company} RETURNING *`;
   if(rows[0])await sendAudit(sql,company,owner,"agent.updated","agent",id,{status});return res.status(200).json({ok:true,agent:rows[0]||null});
  }
  if(b.action==="shift.save"){
   if(!["owner","admin"].includes(membershipRole))return res.status(403).json({ok:false,error:"ADMIN_REQUIRED"});
   const agentId=String(b.agentId||""),weekday=Number(b.weekday),start=String(b.startTime||""),end=String(b.endTime||""),timezone=String(b.timezone||"Africa/Cairo");
   if(!agentId||!Number.isInteger(weekday)||weekday<0||weekday>6||!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(start)||!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(end)||start===end)return res.status(400).json({ok:false,error:"INVALID_SHIFT"});
   const agent=await sql`SELECT id FROM wf_agents WHERE id=${agentId} AND company_id=${company}`;if(!agent.length)return res.status(400).json({ok:false,error:"INVALID_AGENT"});
   const id="sh_"+randomUUID();const rows=await sql`INSERT INTO wf_shifts(id,company_id,agent_id,weekday,start_time,end_time,timezone) VALUES(${id},${company},${agentId},${weekday},${start},${end},${timezone}) RETURNING *`;
   await sendAudit(sql,company,owner,"shift.created","shift",id,{agentId,weekday});return res.status(201).json({ok:true,shift:rows[0]});
  }
  if(b.action==="attendance.checkin"||b.action==="attendance.checkout"){
   const agentId=String(b.agentId||"");const agent=await sql`SELECT id FROM wf_agents WHERE id=${agentId} AND company_id=${company}`;if(!agent.length)return res.status(400).json({ok:false,error:"INVALID_AGENT"});
   if(b.action==="attendance.checkin"){
    const active=await sql`SELECT id FROM wf_attendance WHERE company_id=${company} AND agent_id=${agentId} AND check_out IS NULL LIMIT 1`;if(active.length)return res.status(409).json({ok:false,error:"ALREADY_CHECKED_IN"});
    const id="at_"+randomUUID();const rows=await sql`INSERT INTO wf_attendance(id,company_id,agent_id,notes) VALUES(${id},${company},${agentId},${String(b.notes||"").slice(0,500)}) RETURNING *`;
    await sendAudit(sql,company,owner,"attendance.checkin","attendance",id,{agentId});return res.status(201).json({ok:true,attendance:rows[0]});
   }
   const rows=await sql`UPDATE wf_attendance SET check_out=now(),status='completed',notes=CASE WHEN ${String(b.notes||"")}='' THEN notes ELSE ${String(b.notes||"").slice(0,500)} END WHERE id=(SELECT id FROM wf_attendance WHERE company_id=${company} AND agent_id=${agentId} AND check_out IS NULL ORDER BY check_in DESC LIMIT 1) RETURNING *`;
   if(rows[0])await sendAudit(sql,company,owner,"attendance.checkout","attendance",rows[0].id,{agentId});return res.status(200).json({ok:true,attendance:rows[0]||null});
  }
  if(b.action==="report.submit"){
   const agentId=String(b.agentId||""),type=String(b.reportType||""),summary=String(b.summary||"").trim();
   if(!["start","end"].includes(type)||!summary||summary.length>4000)return res.status(400).json({ok:false,error:"INVALID_REPORT"});
   const agent=await sql`SELECT id FROM wf_agents WHERE id=${agentId} AND company_id=${company}`;if(!agent.length)return res.status(400).json({ok:false,error:"INVALID_AGENT"});
   const id="rp_"+randomUUID();const completed=Array.isArray(b.completedItems)?b.completedItems.slice(0,30):[],pending=Array.isArray(b.pendingItems)?b.pendingItems.slice(0,30):[],evidence=Array.isArray(b.evidence)?b.evidence.slice(0,20):[];
   const rows=await sql`INSERT INTO wf_daily_reports(id,company_id,agent_id,report_type,summary,completed_items,pending_items,evidence) VALUES(${id},${company},${agentId},${type},${summary},${JSON.stringify(completed)}::jsonb,${JSON.stringify(pending)}::jsonb,${JSON.stringify(evidence)}::jsonb) ON CONFLICT(company_id,agent_id,report_date,report_type) DO UPDATE SET summary=EXCLUDED.summary,completed_items=EXCLUDED.completed_items,pending_items=EXCLUDED.pending_items,evidence=EXCLUDED.evidence,submitted_at=now() RETURNING *`;
   await sendAudit(sql,company,owner,"report.submitted","daily_report",rows[0].id,{agentId,type});return res.status(201).json({ok:true,report:rows[0]});
  }
  if(b.action==="knowledge.upload"){
   if(!["owner","admin","operator"].includes(membershipRole))return res.status(403).json({ok:false,error:"INSUFFICIENT_ROLE"});
   const filename=String(b.filename||"").trim(),mime=String(b.mimeType||"application/octet-stream"),data=String(b.dataBase64||"");
   const allowed=["application/pdf","text/plain","text/markdown","text/csv","application/json","image/jpeg","image/png","image/webp"];
   const bytes=Buffer.from(data,"base64");if(!filename||filename.length>240||!allowed.includes(mime)||!bytes.length||bytes.length>2097152)return res.status(400).json({ok:false,error:"INVALID_FILE"});
   const projectId=String(b.projectId||"")||null,agentId=String(b.agentId||"")||null,id="kf_"+randomUUID();
   if(projectId&&!((await sql`SELECT id FROM wf_projects WHERE id=${projectId} AND company_id=${company}`).length))return res.status(400).json({ok:false,error:"INVALID_PROJECT"});
   if(agentId&&!((await sql`SELECT id FROM wf_agents WHERE id=${agentId} AND company_id=${company}`).length))return res.status(400).json({ok:false,error:"INVALID_AGENT"});
   const rows=await sql`INSERT INTO wf_knowledge_files(id,company_id,project_id,agent_id,filename,mime_type,size_bytes,content_base64,uploaded_by) VALUES(${id},${company},${projectId},${agentId},${filename},${mime},${bytes.length},${bytes.toString("base64")},${owner}) RETURNING id,filename,mime_type,size_bytes,project_id,agent_id,created_at`;
   await sendAudit(sql,company,owner,"knowledge.uploaded","knowledge_file",id,{filename});return res.status(201).json({ok:true,file:rows[0]});
  }
  if(b.action==="task.create"){
   const title=String(b.title||"").trim(),agentId=String(b.agentId||"");
   if(!title||title.length>240)return res.status(400).json({ok:false,error:"INVALID_TASK"});
   if(sensitiveInput.test(title+" "+String(b.description||""))||/(?:otp|verification|access)\s*(?:code|pin)[^\n]{0,30}\b\\d{4,8}\b/i.test(title+" "+String(b.description||"")))return res.status(400).json({ok:false,error:"SENSITIVE_INPUT_BLOCKED",message:"لا ترسل كلمات مرور أو مفاتيح أو رموز OTP أو بيانات عملاء حقيقية. استخدم بيانات اختبار منقحة."});
   const agent=agentId?await sql`SELECT id FROM wf_agents WHERE id=${agentId} AND company_id=${company}`:[];
   if(agentId&&!agent.length)return res.status(400).json({ok:false,error:"INVALID_AGENT"});
   const id=randomUUID();const rows=await sql`WITH created AS (
     INSERT INTO wf_tasks(id,company_id,agent_id,title,description,priority,status,created_by,due_at,project_id)
     VALUES(${id},${company},${agentId||null},${title},${String(b.description||"").slice(0,4000)},${String(b.priority||"normal")},'queued',${owner},${b.dueAt?new Date(b.dueAt):null},${String(b.projectId||"")||null})
     RETURNING *
   ), audited AS (
     INSERT INTO wf_audit_events(company_id,actor_id,actor_type,event_type,resource_type,resource_id,details)
     SELECT company_id,${owner},'user','task.created','task',id,jsonb_build_object('title',title) FROM created
     RETURNING id
   )
   SELECT created.* FROM created JOIN audited ON true`;
   return res.status(201).json({ok:true,task:rows[0]});
  }
  if(b.action==="task.update"){
   const id=String(b.id||""),status=String(b.status||"");if(!id||!["queued","in_progress","review","completed","blocked","cancelled"].includes(status))return res.status(400).json({ok:false,error:"INVALID_UPDATE"});
   const rows=await sql`UPDATE wf_tasks SET status=${status},updated_at=now() WHERE id=${id} AND company_id=${company} RETURNING *`;
   if(rows[0])await sendAudit(sql,company,owner,"task.updated","task",id,{status});return res.status(200).json({ok:true,task:rows[0]||null});
  }
  if(b.action==="task.run"){
   if(!process.env.GEMINI_API_KEY)return res.status(503).json({ok:false,error:"AI_NOT_CONFIGURED"});
   const id=String(b.id||"");
   if(!id)return res.status(400).json({ok:false,error:"INVALID_TASK_ID"});
   // Claim the task and create its run in one database statement. If either fails, both roll back.
   const runId=randomUUID();
   const rows=await sql`WITH claimed AS (
     UPDATE wf_tasks SET status='in_progress',updated_at=now()
     WHERE id=${id} AND company_id=${company} AND status='queued'
     RETURNING *
   ), created_run AS (
     INSERT INTO wf_runs(id,company_id,task_id,agent_id,status,input,started_at)
     SELECT ${runId},${company},claimed.id,claimed.agent_id,'running',
       jsonb_build_object('title',claimed.title,'description',claimed.description),now()
     FROM claimed RETURNING id
   )
   SELECT claimed.*,a.name AS agent_name,a.role AS agent_role,a.instructions AS agent_instructions
   FROM claimed JOIN created_run ON true
   LEFT JOIN wf_agents a ON a.id=claimed.agent_id AND a.company_id=claimed.company_id`;
   if(!rows.length){
    const current=await sql`SELECT status FROM wf_tasks WHERE id=${id} AND company_id=${company} LIMIT 1`;
    if(!current.length)return res.status(404).json({ok:false,error:"TASK_NOT_FOUND"});
    return res.status(409).json({ok:false,error:"TASK_NOT_QUEUED",status:current[0].status,message:"المهمة ليست في قائمة الانتظار؛ منعنا تشغيلًا مكررًا."});
   }
   const task=rows[0];
   const knowledge=await sql`SELECT filename,mime_type,content_base64,size_bytes FROM wf_knowledge_files WHERE company_id=${company} AND ((agent_id=${task.agent_id||""}) OR (project_id=${task.project_id||""})) ORDER BY created_at DESC LIMIT 5`;const knowledgeText=knowledge.filter(f=>["text/plain","text/markdown","text/csv","application/json"].includes(f.mime_type)).map(f=>"\nملف معرفة: "+f.filename+"\n"+Buffer.from(f.content_base64,"base64").toString("utf8").slice(0,10000)).join("\n").slice(0,30000);const fileParts=[];let fileBudget=3*1024*1024;for(const f of knowledge){if(["application/pdf","image/jpeg","image/png","image/webp"].includes(f.mime_type)&&f.size_bytes<=fileBudget){fileParts.push({inline_data:{mime_type:f.mime_type,data:f.content_base64}});fileBudget-=f.size_bytes;}}const prompt=["أنت موظف ذكاء اصطناعي متخصص ضمن AI Workforce.","حلل المهمة وقدّم مسودة وخطوات قابلة للتحقق فقط.","لا تنفذ أي إجراء خارجي أو مالي أو أمني أو تعديل بيانات.","لا تدّع الوصول إلى أنظمة خارجية أو نجاح شيء لم يحدث.","أي إجراء حساس يتطلب موافقة المالك وتكامل أداة منفصل.","في OTPProvider لا يعتبر Accepted دليلاً على التسليم؛ يلزم إيصال موثوق، ويجب منع الخصم المكرر.","الموظف: "+(task.agent_name||"مساعد عام")+" — "+(task.agent_role||"محلل")+"\nتعليمات الدور: "+(task.agent_instructions||"حلل المهمة بوضوح.")+"\nعنوان المهمة: "+task.title+"\nالتفاصيل: "+task.description+"\nملفات المعرفة المرتبطة:\n"+knowledgeText].join("\n");
   try{
    const generated=await generateGeminiWithFallback([{role:"user",parts:[{text:prompt},...fileParts]}],{temperature:.35,maxOutputTokens:1800});
    const {data,model}=generated;
    const answer=(data.candidates||[]).flatMap(c=>c.content?.parts||[]).map(p=>p.text||"").join("\n").trim();if(!answer)throw new Error("EMPTY_MODEL_RESPONSE");
    const output={answer,model,execution:"analysis_only"};
    await sql`UPDATE wf_runs SET status='completed',output=${JSON.stringify(output)}::jsonb,evidence=${JSON.stringify([{type:"gemini_response",model,at:new Date().toISOString()}])}::jsonb,finished_at=now() WHERE id=${runId}`;
    await sql`UPDATE wf_tasks SET status='review',updated_at=now() WHERE id=${id}`;await sendAudit(sql,company,owner,"task.run.completed","run",runId,{taskId:id,model});
    return res.status(200).json({ok:true,runId,taskId:id,answer,model,execution:"analysis_only"});
   }catch(err){
    await sql`UPDATE wf_runs SET status='failed',error=${String(err.message||"MODEL_ERROR").slice(0,500)},finished_at=now() WHERE id=${runId}`;
    const retryable=[429,500,502,503,504,529].includes(Number(err.status))||!err.status;await sql`UPDATE wf_tasks SET status=${retryable?'queued':'blocked'},updated_at=now() WHERE id=${id}`;await sendAudit(sql,company,owner,"task.run.failed","run",runId,{taskId:id,retryable,status:err.status||null,model:err.model||null});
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
 }catch(e){console.error("[workforce] request failed",{action:String(b.action||""),code:String(e?.code||e?.name||"UNKNOWN"),message:String(e?.message||"").slice(0,500)});return res.status(500).json({ok:false,error:"WORKFORCE_STORAGE_ERROR",errorCode:String(e?.code||e?.name||"UNKNOWN").slice(0,40),message:"تعذر تنفيذ العملية وحفظها. لم يتم تأكيد أي تغيير؛ أعد المحاولة بعد مراجعة اتصال قاعدة البيانات."});}
}
