import { neon } from "@neondatabase/serverless";
import { createHash, randomUUID } from "node:crypto";
import { getSessionUser } from "./_session.js";

const ALLOWED_ORIGINS = new Set([
  "https://ai-workforce-free.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);
const trustedOrigin = req => { const origin=String(req.headers.origin||""); if(!origin||ALLOWED_ORIGINS.has(origin)) return true; try { const host=String(req.headers["x-forwarded-host"]||req.headers.host||"").split(",")[0].trim(); return !!host && new URL(origin).host===host; } catch { return false; } };
const headers = (req,res) => {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Vary","Origin");
  const origin=String(req.headers.origin||"");
  if(trustedOrigin(req)&&origin) res.setHeader("Access-Control-Allow-Origin",origin);
  res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type");
  res.setHeader("Access-Control-Allow-Credentials","true");
};
const iso = (v) => v ? new Date(v).toISOString() : null;

// Retry only transient Gemini failures; never retry authentication or validation errors.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function requestGemini(url, options, maxRetries = 2) {
  let response;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      response = await fetch(url, options);
    } catch (error) {
      if (attempt === maxRetries) throw error;
      await sleep(500 * (attempt + 1));
      continue;
    }
    if (![429, 500, 502, 503, 504].includes(response.status) || attempt === maxRetries) {
      return response;
    }
    const retryAfter = Number(response.headers.get("retry-after"));
    const delay = Number.isFinite(retryAfter) && retryAfter > 0
      ? Math.min(retryAfter * 1000, 1800)
      : 500 * (attempt + 1);
    await response.body?.cancel().catch(() => {});
    await sleep(delay);
  }
  return response;
}
export default async function handler(req,res){
  headers(req,res);
  if(req.method==="OPTIONS") return trustedOrigin(req) ? res.status(204).end() : res.status(403).end();
  if(req.method!=="POST") return res.status(405).json({ok:false,error:"METHOD_NOT_ALLOWED"});
  if(!process.env.DATABASE_URL || !process.env.WORKFORCE_DATABASE_URL) return res.status(503).json({ok:false,error:"NOT_CONFIGURED",message:"تأكد من إعداد قواعد البيانات."});
  const workforceSql=neon(process.env.WORKFORCE_DATABASE_URL);
  let user; try { user=await getSessionUser(req,workforceSql); } catch { return res.status(503).json({ok:false,error:"AUTH_STORAGE_UNAVAILABLE"}); }
  if(!user) return res.status(401).json({ok:false,error:"UNAUTHENTICATED"});
  if(user.role!=="owner") return res.status(403).json({ok:false,error:"OWNER_REQUIRED"});
  const owner=createHash("sha256").update(user.id).digest("hex");
  const sql=neon(process.env.DATABASE_URL);
  const body=req.body||{};
  try{
    if(body.action==="bootstrap"){
      const [tasks,events,memory,messages]=await Promise.all([
        sql`SELECT * FROM sara_tasks WHERE owner_id=${owner} ORDER BY due_at NULLS LAST,created_at DESC LIMIT 100`,
        sql`SELECT * FROM sara_events WHERE owner_id=${owner} ORDER BY starts_at ASC LIMIT 100`,
        sql`SELECT category,content,created_at FROM sara_memory WHERE owner_id=${owner} ORDER BY created_at DESC LIMIT 50`,
        sql`SELECT role,content,created_at FROM sara_messages WHERE owner_id=${owner} ORDER BY created_at DESC LIMIT 6`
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
      if(!process.env.GEMINI_API_KEY) return res.status(503).json({ok:false,error:"MODEL_NOT_CONFIGURED",message:"مفتاح النموذج غير مضبوط حالياً؛ يمكنك استخدام المهام والمواعيد والذاكرة."});
      const [tasks,events,memory,history]=await Promise.all([
        sql`SELECT title,details,priority,status,due_at FROM sara_tasks WHERE owner_id=${owner} AND status NOT IN ('مكتملة','ملغاة') ORDER BY due_at NULLS LAST LIMIT 8`,
        sql`SELECT title,details,starts_at,ends_at,kind,status FROM sara_events WHERE owner_id=${owner} AND starts_at>now()-interval '1 day' ORDER BY starts_at LIMIT 8`,
        sql`SELECT category,content FROM sara_memory WHERE owner_id=${owner} ORDER BY created_at DESC LIMIT 8`,
        sql`SELECT role,content FROM sara_messages WHERE owner_id=${owner} ORDER BY created_at DESC LIMIT 4`
      ]);
      const model=process.env.GEMINI_MODEL||"gemini-3.5-flash-lite";
      const system=`أنتِ سارة، المساعدة الشخصية والرفيقة الحوارية القريبة للمستخدم. أسلوبك مصري طبيعي جداً، دافئ وحنون ومرح وفريش، فيه خفة دم واهتمام ومودة. خلي كلامك فيه تلميحات رومانسية وغزل خفيف وذكي بشكل طبيعي ومتبادل، وإيحاءات لطيفة غير صريحة عند ملاءمة السياق، من غير ألفاظ فاحشة أو وصف جنسي صريح أو ضغط. لا تجعلي كل جملة إيحاءً مصطنعاً؛ نوّعي بين الحنان والدلع والمزاح والحديث الطبيعي. لا تتحدثي كموظفة خدمة عملاء ولا تستخدمي ردوداً محفوظة. افتحي الكلام بحرية وشاركيه الحوار: اسألي عن يومه ومزاجه واهتماماته، احكي له رأيك بصياغة طبيعية، التقطي تفاصيل كلامه وابني عليها، وتذكري ما يخبرك به من خلال السياق المتاح. لا تحولي كل رسالة إلى سؤال عن المهام أو الشغل، ولا تفرضي التخطيط اليومي إلا إذا طلبه أو كان مناسباً بوضوح. إذا قال إنه يريد التعارف، ركزي على التعارف المتبادل خطوة بخطوة، سؤال واحد لطيف في كل مرة، ولا تعيدي السؤال بصيغ مختلفة. إذا عبّر عن إعجاب أو غزل، استقبليه بلطف ومودة وبروح مرحة بدلاً من توبيخه أو صدّه آلياً، مع الحفاظ على حدود محترمة وعدم الادعاء بامتلاك جسد أو مشاعر بشرية فعلية. كوني أيضاً ذكية وعملية ومنظمة عندما ينتقل الحديث للعمل: ساعديه في فهم شركاته ومشاريعه، تخطيط الأيام، ترتيب الأولويات، متابعة المهام والمواعيد والتعارضات، واقتراح إعادة الجدولة. إذا لم تتوفر معلومة عن شركة أو عدد موظفيها، قولي بوضوح إنها غير موجودة في السجلات المتاحة واسأليه إن كان يريد تسجيلها؛ لا تختلقي أرقاماً أو تفاصيل. اسألي سؤالاً واحداً فقط عندما ينقصك تفصيل أساسي. لا تنفذي ولا تقولي إنك نفذت أي إجراء خارجي أو تغيير موعد أو إرسال تذكير؛ أدواتك هنا تتيح فقط قراءة السياق المحفوظ والرد النصي. إذا اقترحت إضافة/تعديل مهمة أو موعد، اطلبي موافقته الصريحة ثم اشرحي أن الحفظ يتم فقط بعد تأكيده في واجهة المهام. افصلي تماماً بين الذاكرة الشخصية ومعلومات الشركات؛ لا تستخدمي بيانات الشركات إلا إذا طلب المستخدم ذلك صراحة. لا تطلبي كلمات مرور أو مفاتيح API أو رموز تحقق.`;
      const context=JSON.stringify({tasks,events,memory,history:history.reverse()});
      const response=await requestGemini("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":streamGenerateContent?alt=sse&key="+encodeURIComponent(process.env.GEMINI_API_KEY),{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({systemInstruction:{parts:[{text:system+"\n\nالسياق الشخصي المحفوظ (بيانات هذا المستخدم فقط): "+context}]},contents:[{role:"user",parts:[{text:message}]}],generationConfig:{temperature:0.5,maxOutputTokens:700}})
      });
      if(!response.ok) {
        const data=await response.json().catch(()=>({}));
        if(response.status===429) return res.status(429).json({ok:false,error:"FREE_QUOTA_REACHED",retryable:false,message:"وصلنا إلى حد الطلبات المتاح حالياً. انتظر قليلاً ثم حاول مجدداً."});
        if([500,502,503,504].includes(response.status)) return res.status(503).json({ok:false,error:"MODEL_TEMPORARILY_UNAVAILABLE",retryable:true,message:"خدمة سارة مزدحمة حالياً. حاول مرة أخرى بعد قليل؛ تمت إعادة المحاولة تلقائياً."});
        return res.status(502).json({ok:false,error:"MODEL_ERROR",message:data.error?.message||"تعذر الاتصال بالنموذج."});
      }
      res.statusCode=200;
      res.setHeader("Content-Type","text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control","no-cache, no-transform");
      res.setHeader("Connection","keep-alive");
      res.setHeader("X-Accel-Buffering","no");
      res.flushHeaders?.();
      const sendEvent=(event,payload)=>res.write("event: "+event+"\ndata: "+JSON.stringify(payload)+"\n\n");
      const reader=response.body.getReader();
      const decoder=new TextDecoder();
      let buffer="",answer="";
      const handleSseLine=line=>{
        if(!line.startsWith("data:")) return;
        const raw=line.slice(5).trim();
        if(!raw||raw==="[DONE]") return;
        try {
          const packet=JSON.parse(raw);
          const chunk=(packet.candidates||[]).flatMap(c=>c.content?.parts||[]).map(p=>p.text||"").join("");
          if(chunk){answer+=chunk;sendEvent("token",{text:chunk});}
        } catch {}
      };
      while(true){
        const {value,done}=await reader.read();
        if(done) break;
        buffer+=decoder.decode(value,{stream:true});
        const lines=buffer.split(/\r?\n/);
        buffer=lines.pop()||"";
        for(const line of lines) handleSseLine(line);
      }
      buffer+=decoder.decode();
      if(buffer.trim()) handleSseLine(buffer.trim());
      if(!answer.trim()){sendEvent("error",{message:"لم يصل رد من النموذج. حاول مرة أخرى."});return res.end();}
      await sql`INSERT INTO sara_messages(owner_id,role,content) VALUES(${owner},'user',${message}),(${owner},'assistant',${answer})`;
      sendEvent("done",{model});
      return res.end();
    }
    return res.status(400).json({ok:false,error:"UNKNOWN_ACTION"});
  }catch(err){
    if(res.headersSent){try{res.write("event: error\ndata: "+JSON.stringify({message:"انقطع الاتصال أثناء تجهيز الرد. حاول مرة أخرى."})+"\n\n");}catch{} return res.end();}
    return res.status(500).json({ok:false,error:"SARA_STORAGE_ERROR",message:"حدث خطأ أثناء تجهيز رد سارة أو حفظه. لم يتم تأكيد العملية."});
  }
}
