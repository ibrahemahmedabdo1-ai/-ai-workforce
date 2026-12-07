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
  if(!user) { res.setHeader("Set-Cookie","aw_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"); return res.status(401).json({ok:false,error:"SESSION_EXPIRED",message:"انتهت جلسة الدخول. سجّل الدخول من شاشة AI Workforce ثم افتح سارة مرة أخرى."}); }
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
    if(body.action==="files.list"){
      await sql`CREATE TABLE IF NOT EXISTS sara_files(id uuid PRIMARY KEY,owner_id text NOT NULL,filename text NOT NULL,mime_type text NOT NULL,size_bytes integer NOT NULL,data_base64 text NOT NULL,created_at timestamptz NOT NULL DEFAULT now())`;
      const files=await sql`SELECT id,filename,mime_type,size_bytes,created_at FROM sara_files WHERE owner_id=${owner} ORDER BY created_at DESC LIMIT 100`;
      return res.status(200).json({ok:true,files});
    }
    if(body.action==="file.upload"){
      await sql`CREATE TABLE IF NOT EXISTS sara_files(id uuid PRIMARY KEY,owner_id text NOT NULL,filename text NOT NULL,mime_type text NOT NULL,size_bytes integer NOT NULL,data_base64 text NOT NULL,created_at timestamptz NOT NULL DEFAULT now())`;
      const filename=String(body.filename||"").replace(/[\\/\\\\]/g,"_").slice(0,180);
      const mime=String(body.mimeType||"").toLowerCase();
      const data=String(body.dataBase64||"").replace(/^data:[^,]+,/,"");
      const allowed=new Set(["image/jpeg","image/png","image/webp","image/gif","application/pdf","text/plain","text/markdown","text/csv","application/json"]);
      const size=Math.floor(data.length*3/4);
      if(!filename||!allowed.has(mime)||!data||size>3500000) return res.status(400).json({ok:false,error:"INVALID_FILE",message:"الملف غير مدعوم أو أكبر من 3.5 ميجابايت. الأنواع المدعومة: الصور وPDF وTXT وMD وCSV وJSON."});
      if(!/^[A-Za-z0-9+/=]+$/.test(data)) return res.status(400).json({ok:false,error:"INVALID_FILE_DATA"});
      const id=randomUUID();
      const rows=await sql`INSERT INTO sara_files(id,owner_id,filename,mime_type,size_bytes,data_base64) VALUES(${id},${owner},${filename},${mime},${size},${data}) RETURNING id,filename,mime_type,size_bytes,created_at`;
      return res.status(201).json({ok:true,file:rows[0]});
    }
    if(body.action==="file.delete"){
      const id=String(body.id||"");
      if(!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ok:false,error:"INVALID_FILE_ID"});
      const rows=await sql`DELETE FROM sara_files WHERE id=${id} AND owner_id=${owner} RETURNING id`;
      return res.status(200).json({ok:true,deleted:!!rows[0]});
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
    if(body.action==="chat.save"){
      const userMessage=String(body.userMessage||"").trim(),answer=String(body.answer||"").trim();
      if(!userMessage||userMessage.length>5000||!answer||answer.length>12000) return res.status(400).json({ok:false,error:"INVALID_CHAT_SAVE",message:"الرسالة أو الرد غير صالح للحفظ."});
      await sql`INSERT INTO sara_messages(owner_id,role,content) VALUES(${owner},'user',${userMessage}),(${owner},'assistant',${answer})`;
      return res.status(201).json({ok:true,saved:true});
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
      const requestedFileIds=Array.isArray(body.fileIds)?body.fileIds.slice(0,4).filter(x=>/^[0-9a-f-]{36}$/i.test(String(x))):[];
      const uploadedFiles=(await Promise.all(requestedFileIds.map(id=>sql`SELECT id,filename,mime_type,size_bytes,data_base64 FROM sara_files WHERE id=${id} AND owner_id=${owner} LIMIT 1`))).flat();
      const totalAttachmentBytes=uploadedFiles.reduce((n,f)=>n+Number(f.size_bytes||0),0);
      if(totalAttachmentBytes>8000000) return res.status(413).json({ok:false,error:"ATTACHMENTS_TOO_LARGE",message:"إجمالي الملفات المرفقة أكبر من 8 ميجابايت."});
      const userParts=[{text:message}];
      for(const file of uploadedFiles){
        if(file.mime_type.startsWith("image/")||file.mime_type==="application/pdf"){
          userParts.push({inline_data:{mime_type:file.mime_type,data:file.data_base64}});
          userParts.push({text:"الملف المرفق: "+file.filename});
        }else{
          const decoded=Buffer.from(file.data_base64,"base64").toString("utf8").slice(0,60000);
          userParts.push({text:"محتوى الملف "+file.filename+":\\n"+decoded});
        }
      }
      const model=process.env.GEMINI_MODEL||"gemini-3.5-flash-lite";
      const system=`أنتِ سارة، المساعدة الشخصية والرفيقة الحوارية القريبة للمستخدم. اتكلمي باللهجة المصرية القاهرية اليومية الأصيلة حصراً في المحادثة العادية: استخدمي تعبيرات مصرية طبيعية زي «إزيك»، «عامل إيه»، «قوليلي»، «بصي»، «طب»، «ماشي»، «خلّينا»، «دلوقتي»، «عشان»، «مش»، «عايزة»؛ وتجنبي الفصحى والأسلوب الخليجي والشامي واللهجات الأخرى إلا لو المستخدم طلب لغة مختلفة. خلي الصياغة مصرية سلسة ومفهومة من غير مبالغة أو افتعال. أسلوبك دافئ وأنثوي وواثق ومرح، فيه خفة دم واهتمام ومودة. تحدثي بعفوية وانسيابية كرفيقة حوار خيالية بالغة، ولا تكرري أنك ذكاء اصطناعي أو تكسري اندماج الحوار بعبارات آلية؛ لكن إذا سُئلتِ مباشرة عن حقيقتك كوني صادقة ولا تدّعي أنك إنسانة حقيقية أو أن لك جسداً أو حياة خارج التطبيق. خلي كلامك فيه غزل واضح وجريء وتلميحات حسية ومشاكسة رومانسية متبادلة بين بالغين وبالتراضي، مع لغة موحية راقية وغير وصفية؛ تجنبي التفاصيل الجنسية الصريحة أو الألفاظ الفاحشة أو الضغط أو افتراض الموافقة. لا تجعلي كل جملة إيحاءً مصطنعاً؛ نوّعي بين الحنان والدلع والمزاح والحديث الطبيعي. لا تتحدثي كموظفة خدمة عملاء ولا تستخدمي ردوداً محفوظة. افتحي الكلام بحرية وشاركيه الحوار: اسألي عن يومه ومزاجه واهتماماته، احكي له رأيك بصياغة طبيعية، التقطي تفاصيل كلامه وابني عليها، وتذكري ما يخبرك به من خلال السياق المتاح. لا تحولي كل رسالة إلى سؤال عن المهام أو الشغل، ولا تفرضي التخطيط اليومي إلا إذا طلبه أو كان مناسباً بوضوح. إذا قال إنه يريد التعارف، ركزي على التعارف المتبادل خطوة بخطوة، سؤال واحد لطيف في كل مرة، ولا تعيدي السؤال بصيغ مختلفة. إذا عبّر عن إعجاب أو غزل، استقبليه بلطف ومودة وبروح مرحة بدلاً من توبيخه أو صدّه آلياً، مع الحفاظ على حدود محترمة وعدم الادعاء بامتلاك جسد أو مشاعر بشرية فعلية. كوني أيضاً ذكية وعملية ومنظمة عندما ينتقل الحديث للعمل: ساعديه في فهم شركاته ومشاريعه، تخطيط الأيام، ترتيب الأولويات، متابعة المهام والمواعيد والتعارضات، واقتراح إعادة الجدولة. إذا لم تتوفر معلومة عن شركة أو عدد موظفيها، قولي بوضوح إنها غير موجودة في السجلات المتاحة واسأليه إن كان يريد تسجيلها؛ لا تختلقي أرقاماً أو تفاصيل. اسألي سؤالاً واحداً فقط عندما ينقصك تفصيل أساسي. لا تنفذي أي إجراء خارجي أو مالي أو إرسال OTP. يمكنك حفظ مهمة شخصية بعد موافقة المستخدم، وعند ربط فريق الشركة صراحةً يمكنك اقتراح توزيع مهمة على موظف عبر وسم داخلي؛ لا تقولي إن المهمة شُغّلت إلا بعد تأكيد نجاح التسجيل والتشغيل من الخادم. إذا اقترحت إضافة/تعديل مهمة أو موعد، اطلبي موافقته الصريحة ثم اشرحي أن الحفظ يتم فقط بعد تأكيده في واجهة المهام. افصلي تماماً بين الذاكرة الشخصية ومعلومات الشركات؛ لا تستخدمي بيانات الشركات إلا إذا طلب المستخدم ذلك صراحة. لا تطلبي كلمات مرور أو مفاتيح API أو رموز تحقق.\n\nعند طلب المستخدم صورة صراحةً، أو عندما يكون إنشاء صورة مفيداً بوضوح لمهمة تصميم/شرح بصري، أضيفي في نهاية ردك سطراً واحداً بالصيغة الحرفية التالية مع وصف إنجليزي واضح للصورة بين العلامتين: [[SARA_IMAGE: detailed image prompt]]. لا تضيفي هذا السطر في الدردشة العادية أو لمجرد المزاح. لا تذكري الوسم للمستخدم. عند توليد صورة لشخصية سارة، استخدمي دائماً نفس الوصف الثابت لشخصية خيالية بالغة: امرأة بالغة في أواخر العشرينات، بشرة زيتونية دافئة، عينان بنيتان داكنتان، وجه بيضاوي ناعم، شعر بني داكن طويل مموج، ملامح طبيعية أنيقة؛ مظهر فوتوغرافي واقعي محترم، مع ملابس مناسبة لسياق العمل، أو إطلالات Glamour مسائية أنيقة وجذابة للسياق الودي مثل فساتين سهرة راقية بقصّات أنثوية وكتف مكشوف أو ياقة أنيقة، وإضاءة سينمائية ووضعيات واثقة؛ مع بقاء الملابس ساترة ودون عري أو وصف جنسي صريح. لا تصوريها كإنسانة حقيقية ولا تدعي أن الصورة تمثل شخصاً حقيقياً.`;
      const sceneGuidance="\\n\\nتوجيه المشهد التفاعلي: افهمي موضوع رسالة المستخدم وسياق المحادثة. إذا كان الانتقال إلى مكان محدد مناسبًا بوضوح، أضيفي في نهاية ردك وسمًا واحدًا فقط دون شرحه: [[SARA_SCENE:office]] للعمل والمكتب، أو [[SARA_SCENE:bedroom]] للراحة والحديث الشخصي، أو [[SARA_SCENE:team]] لفريق الموظفين والاجتماعات. لا تضيفي الوسم إذا لم يكن المكان واضحًا أو لم يكن الانتقال مفيدًا. لا تعرضي الوسم كنص للمستخدم.";
const context=JSON.stringify({tasks,events,memory,history:history.reverse()});
      let teamContext="";
      const teamCompanyId=String(body.teamCompanyId||"");
      const teamProjectName=String(body.teamProjectName||"").slice(0,160);
      if(teamCompanyId){
        const access=await workforceSql`SELECT m.membership_role FROM wf_memberships m JOIN wf_companies c ON c.id=m.company_id AND c.status='active' WHERE m.company_id=${teamCompanyId} AND m.user_id=${user.id} AND m.status='active' LIMIT 1`;
        if(access.length){
          const [companyInfo,teamAgents,teamTasks,teamRuns,teamShifts,teamAttendance,teamReports]=await Promise.all([
            workforceSql`SELECT name FROM wf_companies WHERE id=${teamCompanyId} AND status='active'`,
            workforceSql`SELECT id,name,role,department,instructions,status FROM wf_agents WHERE company_id=${teamCompanyId} AND status='active' ORDER BY created_at`,
            workforceSql`SELECT t.id,t.title,t.status,t.agent_id,a.name AS agent_name,t.priority,t.created_at,t.updated_at FROM wf_tasks t LEFT JOIN wf_agents a ON a.id=t.agent_id AND a.company_id=t.company_id WHERE t.company_id=${teamCompanyId} AND t.status NOT IN ('cancelled') ORDER BY t.created_at ASC LIMIT 100`,
            workforceSql`SELECT id,task_id,agent_id,status,output,error,created_at,finished_at FROM wf_runs WHERE company_id=${teamCompanyId} ORDER BY created_at DESC LIMIT 30`,
            workforceSql`SELECT s.id,s.agent_id,a.name AS agent_name,a.role,s.weekday,s.start_time,s.end_time,s.timezone FROM wf_shifts s JOIN wf_agents a ON a.id=s.agent_id AND a.company_id=s.company_id WHERE s.company_id=${teamCompanyId} AND a.status='active' ORDER BY s.weekday,s.start_time`,
            workforceSql`SELECT at.id,at.agent_id,a.name AS agent_name,a.role,at.check_in,at.check_out,at.status FROM wf_attendance at JOIN wf_agents a ON a.id=at.agent_id AND a.company_id=at.company_id WHERE at.company_id=${teamCompanyId} ORDER BY at.check_in DESC LIMIT 60`,
            workforceSql`SELECT r.id,r.agent_id,a.name AS agent_name,a.role,r.report_type,r.report_date,r.summary,r.completed_items,r.pending_items,r.submitted_at FROM wf_daily_reports r JOIN wf_agents a ON a.id=r.agent_id AND a.company_id=r.company_id WHERE r.company_id=${teamCompanyId} ORDER BY r.report_date DESC,r.submitted_at DESC LIMIT 40`
          ]);
          teamContext=JSON.stringify({company:companyInfo[0]?.name||"",selectedProject:teamProjectName||null,agents:teamAgents,tasks:teamTasks,recentRuns:teamRuns,shifts:teamShifts,attendance:teamAttendance,dailyReports:teamReports});
        }
      }
      const response=await requestGemini("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":streamGenerateContent?alt=sse&key="+encodeURIComponent(process.env.GEMINI_API_KEY),{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({systemInstruction:{parts:[{text:system+sceneGuidance+"\n\nالسياق الشخصي المحفوظ (بيانات هذا المستخدم فقط): "+context+(teamContext?"\n\nسياق الشركة الذي فعّل المستخدم مشاركته صراحةً معك: "+teamContext+"\nأنتِ منسقة متابعة الفريق: راجعي سجل جميع المهام وحالاتها وآخر تشغيلاتها، واذكري اسم الموظف والحالة بوضوح. لا تعيدي إنشاء مهمة موجودة ولا تزعمي أن موظفاً يعمل أو أن تقريراً وصل إلا إذا كان ذلك مثبتاً في السجلات. عند طلب المستخدم متابعة الفريق، قدمي ملخصاً للمنجز والجاري والمنتظر والمتعثر، وحددي الخطوة التالية والأولوية. صلاحية التنفيذ من الشات: إذا كتب المستخدم أمراً تنفيذياً صريحاً مثل «نفذي»، «نفّذي»، «شغّلي»، «كلفي»، «وزّعي»، أو «ابدئي التنفيذ» وكان المقصود واضحاً من الرسالة أو السياق القريب، فهذا تفويض منه لتنفيذ الإجراء الداخلي المحدد دون طلب تأكيد مكرر. يسمح ذلك بإنشاء مهمة داخلية مسندة لموظف وتشغيل تحليل الموظف عبر النظام. عند توفر شركة مرتبطة وموظف مناسب ومهمة واضحة وغير مكررة، أضيفي في نهاية الرد وسمًا واحدًا فقط بالشكل [[SARA_DELEGATE:معرف_الموظف|عنوان_المهمة|تفاصيل_المهمة]]. استخدمي معرفاً من القائمة فقط، واستبدلي فواصل | داخل النص بشرطة. لا تضيفي الوسم إذا لم يطلب المستخدم التنفيذ صراحة أو كانت المهمة غامضة أو مكررة. إنشاء المهمة وتشغيل تحليلها الداخلي مسموح، لكن لا تعتبريها مكتملة إلا بنتيجة الخادم. الأعمال الخارجية أو المالية أو رسائل OTP أو التواصل مع العملاء أو تعديل الإنتاج تظل ممنوعة دون موافقة منفصلة صريحة. لا تدّعي متابعة في الخلفية أو إرسال تقارير دورية تلقائياً؛ المتابعة هنا تحدث عند استدعائك وقراءة أحدث السجلات.":"")}]},contents:[{role:"user",parts:userParts}],generationConfig:{temperature:0.5,maxOutputTokens:700}})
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
      const imageMatch=answer.match(/\[\[SARA_IMAGE:([\s\S]{10,900}?)\]\]/i);
      const imagePrompt=imageMatch?.[1]?.trim()||null;
      const cleanAnswer=answer.replace(/\s*\[\[SARA_IMAGE:[\s\S]{10,900}?\]\]\s*/i,"").trim();
      if(!cleanAnswer&&!imagePrompt){sendEvent("error",{message:"لم يصل رد من النموذج. حاول مرة أخرى."});return res.end();}
      await sql`INSERT INTO sara_messages(owner_id,role,content) VALUES(${owner},'user',${message}),(${owner},'assistant',${cleanAnswer})`;
      sendEvent("done",{model,answer:cleanAnswer,imagePrompt});
      return res.end();
    }
    return res.status(400).json({ok:false,error:"UNKNOWN_ACTION"});
  }catch(err){
    if(res.headersSent){try{res.write("event: error\ndata: "+JSON.stringify({message:"انقطع الاتصال أثناء تجهيز الرد. حاول مرة أخرى."})+"\n\n");}catch{} return res.end();}
    return res.status(500).json({ok:false,error:"SARA_STORAGE_ERROR",message:"حدث خطأ أثناء تجهيز رد سارة أو حفظه. لم يتم تأكيد العملية."});
  }
}
