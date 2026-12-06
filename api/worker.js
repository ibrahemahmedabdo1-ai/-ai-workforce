import { neon } from "@neondatabase/serverless";
import { createHash, timingSafeEqual, randomUUID } from "node:crypto";

function authorized(req) {
  const expected=String(process.env.WORKFORCE_CRON_SECRET||"");
  const supplied=String(req.headers["x-cron-secret"]||"").replace(/^Bearer\\s+/i,"");
  if(expected.length<32||!supplied)return false;
  const a=createHash("sha256").update(expected).digest();
  const b=createHash("sha256").update(supplied).digest();
  return timingSafeEqual(a,b);
}
const timeText=v=>String(v||"").slice(0,8);
const plusMinutes=(value,n)=>{const [h,m,s]=timeText(value).split(":").map(Number);return h*60+m+(s||0)/60+n;};
const minutes=v=>{const [h,m]=timeText(v).split(":").map(Number);return h*60+m;};

async function monitorShifts(sql) {
  await sql`CREATE TABLE IF NOT EXISTS wf_notifications(
    id text PRIMARY KEY,
    company_id text NOT NULL,
    agent_id text NOT NULL,
    notification_type text NOT NULL,
    reference_date date NOT NULL,
    message text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    read_at timestamptz,
    UNIQUE(company_id,agent_id,notification_type,reference_date)
  )`;
  const shifts=await sql`SELECT s.*,a.name AS agent_name,
    (now() AT TIME ZONE s.timezone)::date AS local_date,
    CASE WHEN s.end_time < s.start_time AND (now() AT TIME ZONE s.timezone)::time < (s.end_time + interval '70 minutes')::time
      THEN (now() AT TIME ZONE s.timezone)::date - 1
      ELSE (now() AT TIME ZONE s.timezone)::date END AS shift_date,
    extract(dow FROM CASE WHEN s.end_time < s.start_time AND (now() AT TIME ZONE s.timezone)::time < (s.end_time + interval '70 minutes')::time
      THEN (now() AT TIME ZONE s.timezone)::date - 1
      ELSE (now() AT TIME ZONE s.timezone)::date END)::int AS shift_weekday,
    (now() AT TIME ZONE s.timezone)::time AS local_time
    FROM wf_shifts s JOIN wf_agents a ON a.id=s.agent_id AND a.company_id=s.company_id
    JOIN wf_companies c ON c.id=s.company_id AND c.status='active'
    WHERE s.active=true AND a.status='active'`;
  let alerts=0,reports=0;
  for(const s of shifts){
    if(Number(s.weekday)!==Number(s.shift_weekday))continue;
    const nowM=minutes(s.local_time), startM=minutes(s.start_time), endM=minutes(s.end_time);
    const day=String(s.shift_date).slice(0,10);
    const attendance=await sql`SELECT id,check_in,check_out FROM wf_attendance
      WHERE company_id=${s.company_id} AND agent_id=${s.agent_id}
      AND check_in >= (${day}::date + ${s.start_time}) AT TIME ZONE ${s.timezone}
      AND check_in < (${day}::date + CASE WHEN ${s.end_time}<${s.start_time} THEN 1 ELSE 0 END + ${s.end_time}) AT TIME ZONE ${s.timezone}
      ORDER BY check_in DESC LIMIT 1`;
    const overnight=endM<startM;
    const missedWindow=(nowM>=startM+10 && nowM<startM+70)||(overnight && nowM<endM);\n    if(missedWindow && (!attendance.length || minutes(new Date(attendance[0].check_in).toLocaleTimeString("en-GB",{timeZone:s.timezone,hour12:false}))>startM+10)){
      const msg="تنبيه تأخر حضور: لم يُسجل بدء الوردية في موعدها للموظف "+s.agent_name+".";
      const n=await sql`INSERT INTO wf_notifications(id,company_id,agent_id,notification_type,reference_date,message)
        VALUES(${"nt_"+randomUUID()},${s.company_id},${s.agent_id},'missed_checkin',${day}::date,${msg})
        ON CONFLICT(company_id,agent_id,notification_type,reference_date) DO NOTHING RETURNING id`;
      alerts+=n.length;
    }
    if(nowM>=startM && nowM<startM+20){
      const existing=await sql`SELECT id FROM wf_daily_reports WHERE company_id=${s.company_id} AND agent_id=${s.agent_id} AND report_date=${day}::date AND report_type='start' LIMIT 1`;
      if(!existing.length){
        const pending=await sql`SELECT id,title,status FROM wf_tasks WHERE company_id=${s.company_id} AND agent_id=${s.agent_id} AND status NOT IN ('completed','cancelled') ORDER BY created_at LIMIT 30`;
        const done=await sql`SELECT id,title,status FROM wf_tasks WHERE company_id=${s.company_id} AND agent_id=${s.agent_id} AND status='completed' AND updated_at::date=${day}::date ORDER BY updated_at DESC LIMIT 30`;
        await sql`INSERT INTO wf_daily_reports(id,company_id,agent_id,report_date,report_type,summary,completed_items,pending_items,evidence)
          VALUES(${"rp_"+randomUUID()},${s.company_id},${s.agent_id},${day}::date,'start',${"تقرير آلي لبداية الوردية. هذا ملخص من سجل المهام، وليس تصريحاً من الموظف."},${JSON.stringify(done)}::jsonb,${JSON.stringify(pending)}::jsonb,'[]'::jsonb)
          ON CONFLICT(company_id,agent_id,report_date,report_type) DO NOTHING`;
        reports++;
      }
    }
    if(nowM>=endM+10 && nowM<endM+70){
      const existing=await sql`SELECT id FROM wf_daily_reports WHERE company_id=${s.company_id} AND agent_id=${s.agent_id} AND report_date=${day}::date AND report_type='end' LIMIT 1`;
      if(!existing.length){
        const pending=await sql`SELECT id,title,status FROM wf_tasks WHERE company_id=${s.company_id} AND agent_id=${s.agent_id} AND status NOT IN ('completed','cancelled') ORDER BY created_at LIMIT 30`;
        const done=await sql`SELECT id,title,status FROM wf_tasks WHERE company_id=${s.company_id} AND agent_id=${s.agent_id} AND status='completed' AND updated_at::date=${day}::date ORDER BY updated_at DESC LIMIT 30`;
        await sql`INSERT INTO wf_daily_reports(id,company_id,agent_id,report_date,report_type,summary,completed_items,pending_items,evidence)
          VALUES(${"rp_"+randomUUID()},${s.company_id},${s.agent_id},${day}::date,'end',${"تقرير آلي لنهاية الوردية. تم تجميع الإنجاز والمتبقي من سجلات النظام فقط."},${JSON.stringify(done)}::jsonb,${JSON.stringify(pending)}::jsonb,'[]'::jsonb)
          ON CONFLICT(company_id,agent_id,report_date,report_type) DO NOTHING`;
        reports++;
        if(!attendance.length || !attendance[0].check_out){
          const msg="تنبيه نهاية الوردية: لم يُسجل إنهاء الحضور للموظف "+s.agent_name+".";
          const n=await sql`INSERT INTO wf_notifications(id,company_id,agent_id,notification_type,reference_date,message)
            VALUES(${"nt_"+randomUUID()},${s.company_id},${s.agent_id},'missing_checkout',${day}::date,${msg})
            ON CONFLICT(company_id,agent_id,notification_type,reference_date) DO NOTHING RETURNING id`;
          alerts+=n.length;
        }
      }
    }
  }
  return {shifts:shifts.length,alerts,reports};
}

async function generateWithFallback(prompt) {
  const primary=process.env.GEMINI_MODEL||"gemini-3.8-flash";
  const models=[...new Set([primary,"gemini-3.6-flash","gemini-3.5-flash-lite"])];
  let lastError=null;
  for(let i=0;i<models.length;i++){
    const model=models[i],attempts=i===0?2:1;
    for(let attempt=0;attempt<attempts;attempt++){
      try{
        const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(process.env.GEMINI_API_KEY),{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{temperature:.35,maxOutputTokens:1400}})
        });
        const data=await response.json().catch(()=>({}));
        if(response.ok)return {data,model};
        lastError=Object.assign(new Error(data.error?.message||"MODEL_ERROR"),{status:response.status});
        if([400,401,403].includes(response.status))break;
        if(![429,500,502,503,504].includes(response.status)||attempt+1===attempts)break;
      }catch(error){lastError=error;if(attempt+1===attempts)break;}
      await new Promise(resolve=>setTimeout(resolve,600*(attempt+1)));
    }
    if([400,401,403].includes(Number(lastError?.status)))throw lastError;
  }
  throw lastError||new Error("MODEL_UNAVAILABLE");
}

async function processOneTask(sql) {
  if(!process.env.GEMINI_API_KEY)return {processed:false,reason:"MODEL_NOT_CONFIGURED"};
  const runId=randomUUID();
  const rows=await sql`WITH candidate AS (
    SELECT t.id FROM wf_tasks t JOIN wf_companies c ON c.id=t.company_id AND c.status='active'
    LEFT JOIN wf_agents a ON a.id=t.agent_id AND a.company_id=t.company_id
    WHERE (t.agent_id IS NULL OR a.status='active') AND t.status='queued' AND (t.due_at IS NULL OR t.due_at<=now())
    ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END,t.created_at
    LIMIT 1 FOR UPDATE OF t SKIP LOCKED
  ), claimed AS (
    UPDATE wf_tasks t SET status='in_progress',updated_at=now()
    FROM candidate c WHERE t.id=c.id RETURNING t.*
  ), run AS (
    INSERT INTO wf_runs(id,company_id,task_id,agent_id,status,input,started_at)
    SELECT ${runId},company_id,id,agent_id,'running',jsonb_build_object('title',title,'description',description),now() FROM claimed
    RETURNING id
  )
  SELECT t.*,a.name AS agent_name,a.role AS agent_role,a.instructions AS agent_instructions
  FROM claimed t JOIN run r ON true LEFT JOIN wf_agents a ON a.id=t.agent_id AND a.company_id=t.company_id`;
  if(!rows.length)return {processed:false,reason:"QUEUE_EMPTY"};
  const t=rows[0];
  try{
    const files=await sql`SELECT filename,mime_type,content_base64 FROM wf_knowledge_files
      WHERE company_id=${t.company_id} AND (agent_id=${t.agent_id||""} OR (agent_id IS NULL AND project_id=${t.project_id||""}))
      AND mime_type IN ('text/plain','text/markdown','text/csv','application/json')
      ORDER BY created_at DESC LIMIT 4`;
    const knowledge=files.map(f=>"\\n"+f.filename+":\\n"+Buffer.from(f.content_base64,"base64").toString("utf8").slice(0,5000)).join("\\n").slice(0,12000);
    const prompt="أنت موظف متخصص في AI Workforce. قدّم تحليلاً ومخرجات قابلة للمراجعة فقط. لا تنفذ إجراءات خارجية أو مالية أو إرسال OTP أو تعديل بيانات. لا تدّع إنجازاً غير مثبت.\\nالموظف: "+(t.agent_name||"مساعد عام")+" — "+(t.agent_role||"محلل")+"\\nتعليمات الدور: "+(t.agent_instructions||"حلل المهمة")+"\\nالمهمة: "+t.title+"\\nالتفاصيل: "+t.description+"\\nملفات المعرفة:"+knowledge;
    const generated=await generateWithFallback(prompt);
    const {data,model}=generated;
    const answer=(data.candidates||[]).flatMap(c=>c.content?.parts||[]).map(p=>p.text||"").join("\\n").trim();
    if(!answer)throw new Error("EMPTY_MODEL_RESPONSE");
    await sql`UPDATE wf_runs SET status='completed',output=${JSON.stringify({answer,model,execution:"analysis_only",worker:true})}::jsonb,evidence=${JSON.stringify([{type:"scheduled_worker",model}])}::jsonb,finished_at=now() WHERE id=${runId}`;
    await sql`UPDATE wf_tasks SET status='review',updated_at=now() WHERE id=${t.id} AND company_id=${t.company_id}`;
    return {processed:true,taskId:t.id,companyId:t.company_id,runId};
  }catch(error){
    const retryable=[429,500,502,503,504].includes(Number(error.status))||!error.status;
    await sql`UPDATE wf_runs SET status='failed',error=${String(error.message||"WORKER_FAILED").slice(0,500)},finished_at=now() WHERE id=${runId}`;
    await sql`UPDATE wf_tasks SET status=${retryable?"queued":"blocked"},updated_at=now() WHERE id=${t.id} AND company_id=${t.company_id}`;
    await sql`INSERT INTO wf_notifications(id,company_id,agent_id,notification_type,reference_date,message)
      VALUES(${"nt_"+randomUUID()},${t.company_id},${t.agent_id||"unassigned"},'task_failed',now()::date,${"تعذر تشغيل المهمة: "+t.title})
      ON CONFLICT(company_id,agent_id,notification_type,reference_date) DO NOTHING`;
    return {processed:false,taskId:t.id,reason:"TASK_FAILED",retryable};
  }
}

export default async function handler(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="POST")return res.status(405).json({ok:false,error:"METHOD_NOT_ALLOWED"});
  if(!authorized(req))return res.status(401).json({ok:false,error:"UNAUTHORIZED"});
  if(!process.env.WORKFORCE_DATABASE_URL)return res.status(503).json({ok:false,error:"DATABASE_NOT_CONFIGURED"});
  try{
    const sql=neon(process.env.WORKFORCE_DATABASE_URL);
    const monitoring=await monitorShifts(sql);
    const worker=await processOneTask(sql);
    return res.status(200).json({ok:true,monitoring,worker,checkedAt:new Date().toISOString()});
  }catch(error){
    return res.status(500).json({ok:false,error:"WORKER_FAILED",message:"تعذر إكمال دورة المراقبة."});
  }
}
