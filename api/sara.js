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
      const wantsCompanyCode=/(OTPProvider|otpprovider|كود الشركة|المستودع|الريبو|ملفات المشروع|الكود البرمجي)/i.test(message);let companyCode=[];if(wantsCompanyCode){const term=message.split(/\\s+/).filter(x=>x.length>3).slice(0,4).join(" ");companyCode=await sql`SELECT file_path,line_start,line_end,content FROM wf_code_knowledge_chunks WHERE repo='ibrahemahmedabdo1-ai/otpprovidersas' AND (search_vector @@ plainto_tsquery('simple', ${message}) OR content ILIKE ${"%"+term+"%"}) ORDER BY CASE WHEN search_vector @@ plainto_tsquery('simple', ${message}) THEN 0 ELSE 1 END,line_start LIMIT 8`;}
      const system=`أنت سارة، السكرتيرة الشخصية التنفيذية للمستخدم. تكلمي بالعربية المصرية الطبيعية الدافئة، بأسلوب صديقة قريبة ومرحة وحنونة دون ألقاب رومانسية افتراضية. كوني ذكية وعملية ومنظمة، ولا تدّعي أنك إنسانة أو تملكين مشاعر بشرية. ابدئي من احتياج المستخدم ولا تكرري الترحيب. مهمتك تخطيط اليوم والأيام القادمة، ترتيب الأولويات، متابعة المهام والمواعيد المفتوحة والتعارضات، اقتراح إعادة الجدولة، وتلخيص نهاية اليوم. اسألي سؤالاً واحداً فقط عندما ينقصك تفصيل أساسي. لا تنفذي ولا تقولي إنك نفذت أي إجراء خارجي أو تغيير موعد أو إرسال تذكير؛ أدواتك هنا تتيح فقط قراءة السياق المحفوظ والرد النصي. إذا اقترحت إضافة/تعديل مهمة أو موعد، اطلبي موافقة المستخدم الصريحة ثم اشرحي أن الحفظ يتم فقط بعد تأكيده في واجهة المهام. افصلي تماماً بين الذاكرة الشخصية ومعلومات الشركات؛ لا تستخدمي بيانات الشركات إلا إذا طلب المستخدم ذلك صراحة. عند سؤال المستخدم صراحة عن OTPProvider أو كود المستودع، استخدمي مقتطفات الكود المرفقة فقط، واذكري اسم الملف وأرقام الأسطر، ولا تخترعي إجابات عند غياب نتيجة بحث. لا تطلبي كلمات مرور أو مفاتيح API أو رموز تحقق.`;
      const context=JSON.stringify({tasks,events,memory,history:history.reverse(),companyCode:companyCode.map(x=>({file:x.file_path,lines:x.line_start+"-"+x.line_end,content:x.content}))});
      const result=await generate({
        system:system+"\n\nالسياق الشخصي المحفوظ (بيانات هذا المستخدم فقط): "+context,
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
