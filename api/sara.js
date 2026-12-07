import { neon } from "@neondatabase/serverless";
import { createHash, randomUUID } from "node:crypto";
import { generate } from "./_lib/gemini.js";

const headers = (res) => {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Access-Control-Allow-Origin","*");
  res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type, X-Workforce-Access-Code");
};
const iso = (v) => v ? new Date(v).toISOString() : null;
export default async function handler(req,res){
  headers(res);
  if(req.method==="OPTIONS") return res.status(204).end();
  if(req.method!=="POST") return res.status(405).json({ok:false,error:"METHOD_NOT_ALLOWED"});
  const code=String(req.headers["x-workforce-access-code"]||"");
  if(!process.env.WORKFORCE_ACCESS_CODE || code!==process.env.WORKFORCE_ACCESS_CODE) return res.status(401).json({ok:false,error:"UNAUTHORIZED"});
  if(!process.env.DATABASE_URL) return res.status(503).json({ok:false,error:"NOT_CONFIGURED",message:"قاعدة بيانات سارة غير مُعدّة على الخادم."});
  const owner=createHash("sha256").update(code).digest("hex");
  const sql=neon(process.env.DATABASE_URL);
  const body=req.body||{};
  try{
    if(body.action==="bootstrap"){
      const [tasks,events,memory,messages]=await Promise.all([
        sql`SELECT * FROM sara_tasks WHERE owner_id=${owner} ORDER BY due_at NULLS LAST,created_at DESC LIMIT 100`,
        sql`SELECT * FROM sara_events WHERE owner_id=${owner} ORDER BY starts_at ASC LIMIT 100`,
        sql`SELECT category,content,created_at FROM sara_memory WHERE owner_id=${owner} ORDER BY created_at DESC LIMIT 50`,
        sql`SELECT role,content,created_at FROM sara_messages WHERE owner_id=${owner} ORDER BY created_at DESC LIMIT 30`
      ]);
      return res.status(200).json({ok:true,tasks,events,memory,messages:messages.reverse()});
    }
    if(body.action==="task.create"){
      const title=String(body.title||"").trim(); if(!title||title.length>240) return res.status(400).json({ok:false,error:"INVALID_TITLE"});
      const id=randomUUID();
      const rows=await sql`INSERT INTO sara_tasks(id,owner_id,title,details,priority,status,due_at) VALUES(${id},${owner},${title},${String(body.details||"").slice(0,3000)},${String(body.priority||"عادية")},'مفتوحة',${body.dueAt?new Date(body.dueAt):null}) RETURNING *`;
      return res.status(201).json({ok:true,task:rows[0]});
    }
    if(body.action==="task.update"){
      const id=String(body.id||""); const status=String(body.status||"");
      if(!id||!["مفتوحة","قيد التنفيذ","مكتملة","مؤجلة","ملغاة"].includes(status)) return res.status(400).json({ok:false,error:"INVALID_UPDATE"});
      const rows=await sql`UPDATE sara_tasks SET status=${status},updated_at=now() WHERE id=${id} AND owner_id=${owner} RETURNING *`;
      return res.status(200).json({ok:true,task:rows[0]||null});
    }
    if(body.action==="event.create"){
      const title=String(body.title||"").trim(), start=new Date(body.startsAt);
      if(!title||title.length>240||!Number.isFinite(start.getTime())) return res.status(400).json({ok:false,error:"INVALID_EVENT"});
      const id=randomUUID();
      const rows=await sql`INSERT INTO sara_events(id,owner_id,title,details,starts_at,ends_at,kind) VALUES(${id},${owner},${title},${String(body.details||"").slice(0,3000)},${start},${body.endsAt?new Date(body.endsAt):null},${String(body.kind||"موعد")}) RETURNING *`;
      return res.status(201).json({ok:true,event:rows[0]});
    }
    if(body.action==="memory.add"){
      const content=String(body.content||"").trim(); if(!content||content.length>2000) return res.status(400).json({ok:false,error:"INVALID_MEMORY"});
      const rows=await sql`INSERT INTO sara_memory(owner_id,category,content) VALUES(${owner},${String(body.category||"معلومة").slice(0,60)},${content}) RETURNING id,category,content,created_at`;
      return res.status(201).json({ok:true,memory:rows[0]});
    }
    if(body.action==="chat"){
      const message=String(body.message||"").trim(); if(!message||message.length>5000) return res.status(400).json({ok:false,error:"INVALID_MESSAGE"});
      const [tasks,events,memory,history]=await Promise.all([
        sql`SELECT title,details,priority,status,due_at FROM sara_tasks WHERE owner_id=${owner} AND status NOT IN ('مكتملة','ملغاة') ORDER BY due_at NULLS LAST LIMIT 20`,
        sql`SELECT title,details,starts_at,ends_at,kind,status FROM sara_events WHERE owner_id=${owner} AND starts_at>now()-interval '1 day' ORDER BY starts_at LIMIT 20`,
        sql`SELECT category,content FROM sara_memory WHERE owner_id=${owner} ORDER BY created_at DESC LIMIT 30`,
        sql`SELECT role,content FROM sara_messages WHERE owner_id=${owner} ORDER BY created_at DESC LIMIT 12`
      ]);
      let companyContext={available:false,message:"بيانات الشركات غير متصلة حاليًا."};
      let companyCode=[];
      try{if(process.env.WORKFORCE_DATABASE_URL){
        const workforceSql=neon(process.env.WORKFORCE_DATABASE_URL);
        const ownerRows=await workforceSql`SELECT id FROM wf_users WHERE role='owner' AND status='active' ORDER BY created_at ASC LIMIT 2`;
        if(ownerRows.length===1){
          const workforceOwner=ownerRows[0].id;
          const [companies,projects,agents,tasks,reports,attendance,shifts,approvals,meetings,runs,knowledge,knowledgeText]=await Promise.all([
            workforceSql`SELECT c.id,c.name,c.status,c.parent_company_id FROM wf_companies c JOIN wf_memberships m ON m.company_id=c.id AND m.user_id=${workforceOwner} AND m.status='active' WHERE c.status='active' ORDER BY CASE WHEN c.id='code-empire' THEN 0 WHEN c.id='otpprovider' THEN 1 ELSE 2 END,c.name`,
            workforceSql`SELECT p.id,p.company_id,p.name,p.description,p.status,c.name company_name FROM wf_projects p JOIN wf_companies c ON c.id=p.company_id WHERE c.status='active' AND (EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workforceOwner} AND m.status='active') OR EXISTS(SELECT 1 FROM wf_memberships m JOIN wf_companies parent ON parent.id=m.company_id WHERE parent.id=c.parent_company_id AND m.user_id=${workforceOwner} AND m.status='active')) ORDER BY c.name,p.name LIMIT 80`,
            workforceSql`SELECT a.id,a.company_id,c.name company_name,a.name,a.role,a.department,a.status,a.project_id,p.name project_name,LEFT(COALESCE(a.instructions,''),700) instructions,pr.profile_json->>'nationality' nationality,pr.profile_json,pr.performance_score,pr.grade FROM wf_agents a JOIN wf_companies c ON c.id=a.company_id LEFT JOIN wf_projects p ON p.id=a.project_id LEFT JOIN wf_agent_profiles pr ON pr.agent_id=a.id AND pr.company_id=a.company_id WHERE EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workforceOwner} AND m.status='active') AND c.status='active' ORDER BY c.name,a.name LIMIT 60`,
            workforceSql`SELECT t.id,t.company_id,c.name company_name,t.project_id,p.name project_name,t.agent_id,a.name employee_name,a.role employee_role,t.title,t.description,t.priority,t.status,t.due_at,t.updated_at FROM wf_tasks t JOIN wf_companies c ON c.id=t.company_id LEFT JOIN wf_agents a ON a.id=t.agent_id AND a.company_id=t.company_id LEFT JOIN wf_projects p ON p.id=t.project_id WHERE EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workforceOwner} AND m.status='active') AND c.status='active' ORDER BY CASE WHEN t.status IN ('queued','in_progress','review','blocked') THEN 0 ELSE 1 END,t.updated_at DESC LIMIT 100`,
            workforceSql`SELECT r.id,r.company_id,c.name company_name,r.agent_id,a.name employee_name,a.role employee_role,r.title,r.period_start,r.period_end,r.summary,r.accomplishments,r.evidence,r.blockers,r.pending,r.status,r.created_at FROM wf_employee_reports r JOIN wf_companies c ON c.id=r.company_id LEFT JOIN wf_agents a ON a.id=r.agent_id AND a.company_id=r.company_id WHERE EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workforceOwner} AND m.status='active') ORDER BY r.created_at DESC LIMIT 35`,
            workforceSql`SELECT x.agent_id,a.name employee_name,c.name company_name,x.check_in,x.check_out,x.status,x.notes FROM wf_attendance x JOIN wf_companies c ON c.id=x.company_id LEFT JOIN wf_agents a ON a.id=x.agent_id AND a.company_id=x.company_id WHERE EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workforceOwner} AND m.status='active') AND x.check_in>now()-interval '30 days' ORDER BY x.check_in DESC LIMIT 50`,
            workforceSql`SELECT s.agent_id,a.name employee_name,c.name company_name,s.weekday,s.start_time,s.end_time,s.timezone,s.active FROM wf_shifts s JOIN wf_companies c ON c.id=s.company_id LEFT JOIN wf_agents a ON a.id=s.agent_id AND a.company_id=s.company_id WHERE EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workforceOwner} AND m.status='active') AND s.active=true ORDER BY c.name,s.weekday,s.start_time LIMIT 200`,
            workforceSql`SELECT x.id,x.company_id,c.name company_name,x.task_id,x.action_type,x.reason,x.status,x.created_at FROM wf_approvals x JOIN wf_companies c ON c.id=x.company_id WHERE EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workforceOwner} AND m.status='active') AND x.status='pending' ORDER BY x.created_at DESC LIMIT 30`,
            workforceSql`SELECT m.id,m.company_id,c.name company_name,m.title,m.agenda,m.starts_at,m.ends_at,m.status,m.summary FROM wf_meetings m JOIN wf_companies c ON c.id=m.company_id WHERE EXISTS(SELECT 1 FROM wf_memberships x WHERE x.company_id=c.id AND x.user_id=${workforceOwner} AND x.status='active') AND m.starts_at>now()-interval '7 days' ORDER BY m.starts_at LIMIT 30`,
            workforceSql`SELECT r.id,r.company_id,c.name company_name,a.name employee_name,r.status,r.created_at,r.finished_at,LEFT(r.output->>'answer',700) answer,r.output->>'model' model,r.evidence,r.error FROM wf_runs r JOIN wf_companies c ON c.id=r.company_id LEFT JOIN wf_agents a ON a.id=r.agent_id AND a.company_id=r.company_id WHERE EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workforceOwner} AND m.status='active') ORDER BY r.created_at DESC LIMIT 20`,
            workforceSql`SELECT k.company_id,c.name company_name,k.filename,k.mime_type,k.size_bytes,k.created_at FROM wf_knowledge_files k JOIN wf_companies c ON c.id=k.company_id WHERE EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workforceOwner} AND m.status='active') ORDER BY k.created_at DESC LIMIT 60`,
            workforceSql`SELECT k.company_id,k.filename,k.mime_type,k.content_base64 FROM wf_knowledge_files k JOIN wf_companies c ON c.id=k.company_id WHERE EXISTS(SELECT 1 FROM wf_memberships m WHERE m.company_id=c.id AND m.user_id=${workforceOwner} AND m.status='active') AND k.mime_type IN ('text/plain','text/markdown','application/json','text/csv') ORDER BY k.created_at DESC LIMIT 12`
          ]);
          const requestedCompany=String(body.companyId||"otpprovider");
          const selectedCompany=companies.find(x=>x.id===requestedCompany)||companies.find(x=>x.id==="otpprovider")||companies[0]||null;
          let remainingKnowledge=14000;const knowledgeContent=[];for(const file of knowledgeText){if(remainingKnowledge<=0)break;const content=Buffer.from(file.content_base64||"","base64").toString("utf8").slice(0,Math.min(2500,remainingKnowledge));if(content){knowledgeContent.push({company_id:file.company_id,filename:file.filename,mime_type:file.mime_type,content});remainingKnowledge-=content.length;}}
          companyContext={available:true,selectedCompany,companies,projects,employees:agents,tasks,reports,attendance,shifts,pendingApprovals:approvals,meetings,recentRuns:runs,knowledgeFiles:knowledge,knowledgeContent};
          let matches=await workforceSql`SELECT file_path,line_start,line_end,content FROM wf_code_knowledge_chunks WHERE search_vector @@ plainto_tsquery('simple',${message}) ORDER BY created_at DESC LIMIT 6`;
          if(!matches.length)matches=await workforceSql`SELECT file_path,line_start,line_end,content FROM wf_code_knowledge_chunks ORDER BY created_at DESC LIMIT 4`;
          companyCode=matches.map(x=>({file:x.file_path,lines:x.line_start+"-"+x.line_end,content:x.content}));
        }
      }}catch(workError){console.error("sara.workforce_context",String(workError?.message||"unavailable").slice(0,160));companyContext={available:false,message:"تعذر الوصول إلى بيانات الشركات حاليًا."};companyCode=[];}
      const system=`أنت سارة، المساعدة الذكية الشاملة والموثوقة لصاحب المنصة. لستِ محصورة في السكرتارية الشخصية أو في شركة واحدة. تحدثي بالعربية المصرية الطبيعية الدافئة والواضحة، وكوني ذكية وعملية ومنظمة دون ادعاء أنك إنسانة أو تملكين مشاعر بشرية.
      نطاق مساعدتك يشمل كل شيء: إدارة الشركات والاستراتيجية والخطط والقرارات والمشكلات والتقارير؛ الموظفين والمهام والأداء والحضور والورديات والتدريب والمتابعة؛ كل المشروعات والملفات والمعرفة؛ حياة المستخدم الشخصية ومواعيده ومشاويره وأهدافه وتخطيطه؛ والبحث والتحليل والكتابة والتعلم والأفكار والنقاشات العامة.
      استخدمي سياق الشركات والمشروعات والموظفين المرفق تلقائيًا عندما يكون ذا صلة، حتى لو لم يذكر المستخدم اسم الشركة صراحة. لا تطلبي منه إعادة معلومات موجودة في السياق. إذا كان المقصود غير واضح بين شركتين أو مشروعين، اسألي سؤالًا واحدًا محددًا. اختيار الشركة النشطة تفضيل للسياق وليس قيدًا يمنعك من الاستعانة بشركة أخرى يذكرها المستخدم.
      لديك ذاكرة شخصية مستقلة، وبيانات الشركات تبقى في قاعدة بياناتها. اجمعي السياق المناسب للرد دون نقل سجلات الشركات إلى الذاكرة الشخصية أو خلط الملكيات والصلاحيات. لا تعرضي بيانات غير لازمة أو أسرارًا أو بيانات شخصية حساسة للموظفين أو العملاء.
      قدمي تحليلاً واقتراحات وخططًا ومقارنات ومسودات وتقارير. فرّقي بوضوح بين الحقائق المسجلة والاستنتاجات والاقتراحات. لا تخترعي إنجازات أو حالة تشغيل أو نتائج أو بيانات غير موجودة. عند الاستناد إلى ملفات الكود، اذكري اسم الملف والأسطر المتاحة، ووضحي أن فهرسة الكود قد تكون جزئية.
      لا تدّعي تنفيذ إجراء أو إرسال رسالة أو تغيير موعد أو تعديل موظف أو مهمة أو صرف مال أو تشغيل تكامل أو نشر مشروع. قبل أي إجراء خارجي أو مالي أو أمني أو حساس، اعرضي المطلوب وتأثيره واطلبي موافقة صريحة؛ الموافقة وحدها لا تعني أن التنفيذ تم. لا تطلبي كلمات مرور أو مفاتيح API أو رموز تحقق أو OTP حقيقية. إذا لم تتوفر بيانات الشركة في السياق، قولي ذلك بوضوح ولا تتظاهري بأنك راجعتيها.`;
      const context=JSON.stringify({personal:{tasks,events,memory,history:history.reverse()},work:companyContext,codeKnowledge:companyCode});
      const result=await generate({
        system:system+"\n\nالسياق الشخصي وسياق الشركات المصرح بها للمستخدم: "+context,
        contents:[{role:"user",parts:[{text:message}]}],
        generationConfig:{temperature:0.65,maxOutputTokens:1800}
      },{onAttempt:(a)=>console.log("sara.model",JSON.stringify(a))});
      if(!result.ok){
        // Nothing is saved on failure, so a retry from the client cannot duplicate the message; no technical provider text is exposed.
        return res.status(result.kind==="config"?503:result.kind==="quota"?429:502).json({ok:false,error:"MODEL_UNAVAILABLE",kind:result.kind,retryable:result.retryable,message:result.userMessage});
      }
      const answer=result.answer,model=result.model;
      await sql`INSERT INTO sara_messages(owner_id,role,content) VALUES(${owner},'user',${message}),(${owner},'assistant',${answer})`;
      return res.status(200).json({ok:true,answer,model});
    }
    return res.status(400).json({ok:false,error:"UNKNOWN_ACTION"});
  }catch(err){
    return res.status(500).json({ok:false,error:"SARA_STORAGE_ERROR",message:"حدث خطأ أثناء حفظ بيانات سارة. لم يتم تأكيد العملية."});
  }
}
