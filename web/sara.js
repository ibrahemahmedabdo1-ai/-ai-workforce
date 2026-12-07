(()=>{const $=s=>document.querySelector(s);const stageState=(name,label)=>{const s=$("#saraStage");if(s)s.dataset.state=name;const l=$("#stageStatus");if(l)l.textContent=label;const a=$("#saraAvatar");if(a)a.dataset.state=name;};const stageCaption=t=>{const e=$("#stageCaption");if(e&&t)e.textContent=String(t).slice(0,180)};const state={data:{tasks:[],events:[],memory:[],messages:[],files:[]},locked:false,selectedFiles:[],teamCompanyId:localStorage.getItem("sara_team_company_id")||"",teamProjectId:localStorage.getItem("sara_team_project_id")||"",teamProjects:[],teamAgents:[],teamData:null,activeTeamAgent:""};const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));let voiceMode=false,voiceBusy=false,voiceRecognition=null,voiceFinalIndex=0;const startLiveRecognition=()=>{if(!voiceMode||voiceBusy)return;const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){voiceMode=false;toast("المتصفح لا يدعم المحادثة الصوتية المباشرة. استخدم Chrome أو Edge.");return}if(voiceRecognition){try{voiceRecognition.start();return}catch{}}voiceRecognition=new SR();voiceRecognition.lang="ar-EG";voiceRecognition.continuous=true;voiceRecognition.interimResults=true;voiceRecognition.onstart=()=>{stageState("listening","سارة سامعاك دلوقتي…");stageCaption("اتكلم براحتك بالمصري، وأنا هرد عليك بصوتي.");$("#voiceInput").textContent="⏹ إنهاء المحادثة الصوتية"};voiceRecognition.onresult=e=>{let interim="",finalText="";for(let i=e.resultIndex;i<e.results.length;i++){const part=e.results[i][0]?.transcript||"";if(e.results[i].isFinal)finalText+=part+" ";else interim+=part}if(interim)$("#chatInput").value=interim;if(finalText.trim()&&!voiceBusy){$("#chatInput").value=finalText.trim();voiceBusy=true;try{voiceRecognition.stop()}catch{}$("#chatForm").requestSubmit()}};voiceRecognition.onerror=e=>{if(e.error!=="no-speech"&&e.error!=="aborted")toast("مشكلة في الميكروفون: "+e.error)};voiceRecognition.onend=()=>{voiceRecognition=null;if(voiceMode&&!voiceBusy)setTimeout(startLiveRecognition,350)};try{voiceRecognition.start()}catch{voiceRecognition=null;setTimeout(()=>{if(voiceMode&&!voiceBusy)startLiveRecognition()},500)}};const speakSara=text=>{if(!voiceMode||!("speechSynthesis"in window)){voiceBusy=false;if(voiceMode)startLiveRecognition();return}speechSynthesis.cancel();const utter=new SpeechSynthesisUtterance(String(text||""));utter.lang="ar-EG";utter.rate=.80;utter.pitch=1.06;utter.volume=1;const voices=speechSynthesis.getVoices();const ar=voices.filter(v=>/^ar([-_]|$)/i.test(v.lang));const eg=ar.filter(v=>/^ar[-_]eg$/i.test(v.lang));const preferred=eg.find(v=>/female|hoda|salma|laila|layla|sara|sarah/i.test(v.name))||eg[0]||ar.find(v=>/female|hoda|salma|laila|layla|sara|sarah/i.test(v.name))||ar[0];if(preferred)utter.voice=preferred;stageState("speaking","سارة بترد عليك بصوتها…");utter.onend=()=>{voiceBusy=false;if(voiceMode)startLiveRecognition();else stageState("idle","سارة معاك دلوقتي")};utter.onerror=()=>{voiceBusy=false;if(voiceMode)startLiveRecognition();else stageState("idle","سارة معاك دلوقتي")};speechSynthesis.speak(utter)};const stopLiveVoice=()=>{voiceMode=false;voiceBusy=false;if(voiceRecognition){try{voiceRecognition.onend=null;voiceRecognition.stop()}catch{}voiceRecognition=null}if("speechSynthesis"in window)speechSynthesis.cancel();$("#voiceInput").textContent="🎙 محادثة صوتية مباشرة";stageState("idle","سارة معاك دلوقتي");toast("تم إنهاء المحادثة الصوتية");};const toast=t=>{const e=$("#toast");e.textContent=t;e.classList.add("show");setTimeout(()=>e.classList.remove("show"),2400)};const date=v=>v?new Date(v).toLocaleString("ar-EG",{dateStyle:"medium",timeStyle:"short"}):"بدون موعد";const toISO=v=>v?new Date(v).toISOString():null;async function api(action,payload={}){const apiBase=location.protocol==="file:"?"https://ai-workforce-free.vercel.app":"";const r=await fetch(apiBase+"/api/sara",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...payload})});const d=await r.json();if(!r.ok){const error=new Error(d.message||d.error||"تعذر الاتصال");error.code=d.error||"API_ERROR";throw error}return d}function addBubble(text,who){const e=document.createElement("div");e.className="bubble "+who;e.textContent=text;$("#messages").append(e);$("#messages").scrollTop=$("#messages").scrollHeight;return e}
async function generateSaraImage(prompt){
  if(!window.puter?.ai?.txt2img)throw new Error("خدمة الصور لم تكتمل تحميلها. حدّث الصفحة وحاول مرة أخرى.");
  if(!puter.auth.isSignedIn())await puter.auth.signIn();
  const image=await puter.ai.txt2img("Photorealistic editorial photograph. "+prompt+" Keep the same fictional adult woman character identity: late-twenties adult woman, warm olive skin, dark brown eyes, soft oval face, long wavy dark brown hair, natural elegant features. Respectful, tasteful, fully clothed, context-appropriate styling.",{provider:"cloudflare",model:"@cf/black-forest-labs/flux-1-schnell",steps:4,width:1024,height:1024});
  if(!image?.src)throw new Error("خدمة الصور لم تُرجع صورة قابلة للعرض.");
  const wrap=document.createElement("div");wrap.className="bubble sara image-bubble";
  const caption=document.createElement("p");caption.textContent="دي الصورة اللي جهزتهالك 🌷";
  const img=document.createElement("img");img.src=image.src;img.alt="صورة أنشأتها سارة";img.loading="lazy";
  const link=document.createElement("a");link.href=image.src;link.target="_blank";link.rel="noopener noreferrer";link.textContent="فتح الصورة بالحجم الكامل";
  wrap.append(caption,img,link);$("#messages").append(wrap);$("#messages").scrollTop=$("#messages").scrollHeight;
}
async function fallbackPuterChat(message){
  if(!window.puter?.ai?.chat)throw new Error("خدمة المحادثة البديلة لم تُحمّل. حدّث الصفحة وحاول مرة أخرى.");
  if(!puter.auth.isSignedIn())await puter.auth.signIn();
  const company=state.teamData?.company||null;
  const companyContext=state.teamData?JSON.stringify({
    company,
    companies:state.teamData.companies||[],
    projects:state.teamData.projects||[],
    agents:(state.teamData.agents||[]).map(a=>({id:a.id,name:a.name,role:a.role,department:a.department,status:a.status,instructions:a.instructions})),
    tasks:(state.teamData.tasks||[]).map(t=>({id:t.id,title:t.title,description:t.description,status:t.status,priority:t.priority,agent_id:t.agent_id})),
    runs:(state.teamData.runs||[]).slice(0,10).map(x=>({task_id:x.task_id,status:x.status,error:x.error,created_at:x.created_at}))
  }).slice(0,24000):"لم يتم تحميل بيانات فريق الشركة بعد.";
  const personalContext=JSON.stringify({
    tasks:(state.data.tasks||[]).slice(0,12),
    events:(state.data.events||[]).slice(0,12),
    memory:(state.data.memory||[]).slice(0,20)
  }).slice(0,12000);
  const system="أنتِ سارة، المساعدة الشخصية والتنفيذية للمستخدم. تحدثي باللهجة المصرية الطبيعية، بدفء ووضوح ومن غير مبالغة. استخدمي فقط المعلومات المسجلة في السياق التالي، ولا تختلقي شركات أو موظفين أو مهام أو مواعيد. إذا سُئلتِ عن الشركات فاعرضي الاسم والمعرّف كما هما من بيانات قاعدة الشركة. إذا كانت البيانات غير محمّلة فقولي ذلك بوضوح. لا تدّعي تنفيذ أي مهمة أو إجراء خارجي؛ يمكنك التحليل والاقتراح فقط. لا ترسلي OTP ولا تنفذي معاملات مالية أو تغييرات خارجية. بيانات المستخدم الشخصية: "+personalContext+" بيانات الشركة المختارة: "+companyContext;
  const history=(state.data.messages||[]).slice(-8).map(m=>({role:m.role==="assistant"?"assistant":"user",content:String(m.content||"").slice(0,4000)}));
  const result=await puter.ai.chat([{role:"system",content:system},...history,{role:"user",content:message}],{model:"gemini-3.5-flash-lite"});
  const content=result?.message?.content;
  const answer=typeof content==="string"?content:Array.isArray(content)?content.map(x=>x?.text||"").join("\n").trim():"";
  if(!answer)throw new Error("لم يُرجع النموذج رداً نصياً.");
  await api("chat.save",{userMessage:message,answer});
  state.data.messages=[...(state.data.messages||[]),{role:"user",content:message},{role:"assistant",content:answer}].slice(-100);
  return answer;
}
async function streamChat(message){
  stageState("thinking","سارة بتفكر في كلامك…");stageCaption("بسمعك وبجهز لك رد مناسب.");
  const bubble=addBubble("سارة بتكتب لك…","sara");bubble.classList.add("typing");
  try{
    const apiBase=location.protocol==="file:"?"https://ai-workforce-free.vercel.app":"";
    const response=await fetch(apiBase+"/api/sara",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"chat",message,fileIds:state.selectedFiles.map(f=>f.id),teamCompanyId:state.teamCompanyId,teamProjectId:state.teamProjectId,teamProjectName:$("#teamProjectSelect")?.selectedOptions?.[0]?.textContent||"",executionRequested:/نفذ(?:ي|وا|ه|ها|هم)?|نفّذ(?:ي|وا|ه|ها|هم)?|شغّل(?:ي|وا)?|كلف(?:ي|ه|وا)?|وزّع(?:ي|ه|وا)?|ابدأ(?:ي)?\s+التنفيذ/i.test(message)})});
    if(!response.ok){const data=await response.json().catch(()=>({}));const error=new Error(data.message||data.error||"تعذر الاتصال بسارة");error.code=data.error||"API_ERROR";throw error}
    if(!response.body||!response.headers.get("content-type")?.includes("text/event-stream"))throw new Error("الخادم لم يبدأ بث الرد. أعد تشغيل النسخة المحلية.");
    let started=false,buffer="";
    const handleBlock=block=>{
      let event="message",data="";
      for(const line of block.split(/\r?\n/)){if(line.startsWith("event:"))event=line.slice(6).trim();else if(line.startsWith("data:"))data+=line.slice(5).trim()}
      if(!data)return;
      const payload=JSON.parse(data);
      if(event==="token"){stageState("speaking","سارة بتتكلم معاك…");bubble.classList.remove("typing");if(!started){bubble.textContent="";started=true}bubble.textContent+=payload.text||"";$("#messages").scrollTop=$("#messages").scrollHeight}
      if(event==="done"){
        bubble.classList.remove("typing");bubble.textContent=payload.answer||bubble.textContent;
        const delegation=bubble.textContent.match(/\[\[SARA_DELEGATE:([^|]+)\|([^|]{1,180})\|([\s\S]{1,2500}?)\]\]/);
        if(delegation&&state.teamCompanyId&&/نفذ(?:ي|وا|ه|ها|هم)?|نفّذ(?:ي|وا|ه|ها|هم)?|شغّل(?:ي|وا)?|كلف(?:ي|ه|وا)?|وزّع(?:ي|ه|وا)?|ابدأ(?:ي)?\s+التنفيذ/i.test(message)){
          const agentId=delegation[1].trim(),title=delegation[2].trim(),description=delegation[3].trim();
          bubble.textContent=bubble.textContent.replace(delegation[0],"").trim();
          (async()=>{const base="";const opts={method:"POST",credentials:"include",headers:{"Content-Type":"application/json"}};const cr=await fetch(base+"/api/workforce",{...opts,body:JSON.stringify({action:"task.create",companyId:state.teamCompanyId,agentId,title,description,projectId:state.teamProjectId||null,priority:"normal"})});const cd=await cr.json();if(!cr.ok)throw new Error(cd.message||cd.error);addBubble("سجلت المهمة للموظف "+(state.teamAgents.find(a=>a.id===agentId)?.name||"المحدد")+". هبدأ تشغيل تحليل الذكاء الاصطناعي الآن.","sara");const rr=await fetch(base+"/api/workforce",{...opts,body:JSON.stringify({action:"task.run",companyId:state.teamCompanyId,id:cd.task.id})});const rd=await rr.json();if(!rr.ok){addBubble("المهمة محفوظة في قائمة الانتظار، لكن التشغيل لم يكتمل: "+(rd.message||rd.error),"sara");return;}addBubble("نتيجة الموظف "+(state.teamAgents.find(a=>a.id===agentId)?.name||"") +":\n"+rd.answer,"sara");await loadTeamDashboard(state.teamCompanyId).catch(()=>{});})().catch(err=>addBubble("لم أستطع تسجيل المهمة للفريق: "+err.message,"sara"));
        }else if(delegation){bubble.textContent=bubble.textContent.replace(delegation[0],"").trim();addBubble("فعّل ربط فريق الشركة أولاً قبل توزيع المهام.","sara");}
        const scene=bubble.textContent.match(/\[\[SARA_SCENE:(office|bedroom|team)\]\]/i);
        if(scene&&window.SaraWorld)window.SaraWorld.go(scene[1],false);
        bubble.textContent=bubble.textContent.replace(/\s*\[\[SARA_SCENE:(?:office|bedroom|team)\]\]/ig,"").trim();
        stageState("idle","سارة معاك دلوقتي");stageCaption(bubble.textContent);if(voiceMode&&payload.answer)speakSara(payload.answer);
        if(payload.imagePrompt)generateSaraImage(payload.imagePrompt).catch(err=>addBubble("حاولت أجهز الصورة لكن حصلت مشكلة: "+(err.message||"تعذر التوليد"),"sara"));
      }
      if(event==="error")throw new Error(payload.message||"تعذر إكمال الرد");
    };
    const reader=response.body.getReader(),decoder=new TextDecoder();
    while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const blocks=buffer.split(/\r?\n\r?\n/);buffer=blocks.pop()||"";for(const block of blocks)handleBlock(block)}
    buffer+=decoder.decode();if(buffer.trim())handleBlock(buffer);
    if(!started)bubble.textContent="لم يصل رد من سارة. حاولي مرة أخرى.";
  }catch(error){
    if(error.code==="MODEL_NOT_CONFIGURED"){
      try{
        bubble.classList.remove("typing");bubble.textContent="سارة بتجهز الرد من خلال الخدمة البديلة…";
        const answer=await fallbackPuterChat(message);
        bubble.textContent=answer;stageState("idle","سارة معاك دلوقتي");stageCaption(answer);
        if(voiceMode)speakSara(answer);
        return;
      }catch(fallbackError){
        bubble.classList.remove("typing");bubble.textContent="تعذر تشغيل المحادثة البديلة: "+(fallbackError.message||"حاول تسجيل الدخول إلى Puter ثم أعد الإرسال.");
        stageState("idle","موجودة معاك");stageCaption("المحادثة تحتاج تسجيل الدخول إلى خدمة النموذج.");
        return;
      }
    }
    stageState("idle","موجودة معاك");bubble.remove();throw error
  }
}function showData(){const files=state.data.files||[];$("#fileLibrary").innerHTML=files.length?files.map(f=>'<div class="item"><div><b>'+esc(f.filename)+'</b><small>'+esc(f.mime_type)+' • '+(Number(f.size_bytes)/1024).toFixed(1)+' KB • '+esc(date(f.created_at))+'</small></div><button class="soft" data-delete-file="'+esc(f.id)+'">حذف</button></div>').join(""):'<p class="fine">لم ترفع ملفات بعد.</p>';const tasks=state.data.tasks||[],events=state.data.events||[],memory=state.data.memory||[];$("#tasks").innerHTML=tasks.length?tasks.map(t=>'<div class="item"><div><b>'+esc(t.title)+'</b><small>'+esc(t.details)+' • '+esc(t.priority)+' • '+esc(date(t.due_at))+'</small></div><select data-task="'+esc(t.id)+'"><option '+(t.status==="مفتوحة"?"selected":"")+' value="مفتوحة">مفتوحة</option><option '+(t.status==="قيد التنفيذ"?"selected":"")+' value="قيد التنفيذ">قيد التنفيذ</option><option '+(t.status==="مكتملة"?"selected":"")+' value="مكتملة">مكتملة</option><option '+(t.status==="مؤجلة"?"selected":"")+' value="مؤجلة">مؤجلة</option><option '+(t.status==="ملغاة"?"selected":"")+' value="ملغاة">ملغاة</option></select></div>').join(""):'<p class="fine">لا توجد مهام بعد.</p>';$("#events").innerHTML=events.length?events.map(x=>'<div class="item"><div><b>'+esc(x.title)+'</b><small>'+esc(x.kind)+' • '+esc(date(x.starts_at))+' • '+esc(x.details)+'</small></div><span class="pill">'+esc(x.status)+'</span></div>').join(""):'<p class="fine">لا توجد مواعيد مسجلة.</p>';$("#memories").innerHTML=memory.length?memory.map(x=>'<div class="item"><div><b>'+esc(x.category)+'</b><small>'+esc(x.content)+'</small></div><span class="pill">'+esc(date(x.created_at))+'</span></div>').join(""):'<p class="fine">لم تحفظ سارة معلومات شخصية بعد.</p>'}async function refresh(){try{const d=await api("bootstrap");try{const f=await api("files.list");d.files=f.files||[]}catch{}state.data=d;showData();$("#saraDbStatus").textContent="بيانات سارة متصلة";if(d.messages?.length){$("#messages").innerHTML="";d.messages.forEach(m=>addBubble(m.content,m.role==="user"?"user":"sara"))}}catch(err){$("#saraDbStatus").textContent="تعذر اتصال بيانات سارة";throw err}}function teamApi(action,payload={}){const base="";return fetch(base+"/api/workforce",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,companyId:state.teamCompanyId,...payload})}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"تعذر الاتصال ببيانات الشركة");return d})}
function renderTeamDashboard(){
 const d=state.teamData||{},project=$("#teamProjectSelect")?.value||"",agents=(d.agents||[]).filter(a=>!project||!a.project_id||a.project_id===project),tasks=(d.tasks||[]).filter(t=>!project||!t.project_id||t.project_id===project),runs=d.runs||[],reports=d.reports||[],attendance=d.attendance||[];
 $("#teamStats").innerHTML='<div class="team-stat"><b>'+agents.length+'</b><small>موظف ظاهر</small></div><div class="team-stat"><b>'+tasks.length+'</b><small>مهمة</small></div><div class="team-stat"><b>'+tasks.filter(t=>["queued","in_progress","review"].includes(t.status)).length+'</b><small>مهام مفتوحة أو للمراجعة</small></div><div class="team-stat"><b>'+attendance.filter(x=>!x.check_out).length+'</b><small>داخل الوردية</small></div>';
 $("#teamAgentsList").innerHTML=agents.length?agents.map(a=>'<article class="team-agent-card"><div><b>'+esc(a.name)+'</b><small>'+esc(a.role)+' • '+esc(a.department||"")+'</small></div><span class="pill">'+esc(a.status||"active")+'</span><button type="button" class="soft" data-team-chat="'+esc(a.id)+'">محادثة الموظف</button></article>').join(""):'<p class="fine">لا يوجد موظفون في الشركة المختارة، أو لم تُحمّل بياناتهم.</p>';
 $("#teamChatAgent").innerHTML='<option value="">اختر الموظف</option>'+agents.filter(a=>a.status==="active").map(a=>'<option value="'+esc(a.id)+'">'+esc(a.name)+' — '+esc(a.role)+'</option>').join("");
 $("#teamTasksList").innerHTML=tasks.length?tasks.map(t=>'<div class="item"><div><b>'+esc(t.title)+'</b><small>'+esc(t.agent_name||agents.find(a=>a.id===t.agent_id)?.name||"بدون مسؤول")+' • '+esc(t.priority||"عادية")+' • '+esc(t.status)+'</small></div>'+(t.status==="queued"?'<button class="soft" data-team-run="'+esc(t.id)+'">تشغيل التحليل</button>':'<span class="pill">'+esc(t.status)+'</span>')+'</div>').join(""):'<p class="fine">لا توجد مهام مسجلة للشركة.</p>';
 $("#teamRunsList").innerHTML=runs.length?runs.slice(0,12).map(x=>'<div class="item"><div><b>'+esc(tasks.find(t=>t.id===x.task_id)?.title||"تشغيل موظف")+'</b><small>'+esc(x.status)+' • '+esc(date(x.created_at))+'</small></div><span class="pill">'+esc(x.output?.model||x.error||"سجل تشغيل")+'</span></div>').join(""):'<p class="fine">لا توجد تشغيلات مسجلة بعد.</p>';
 $("#teamReportsList").innerHTML=reports.length?reports.slice(0,12).map(x=>'<div class="item"><div><b>'+esc(x.agent_name||agents.find(a=>a.id===x.agent_id)?.name||"موظف")+' • '+(x.report_type==="start"?"بداية الوردية":"نهاية الوردية")+'</b><small>'+esc(x.summary||"")+' • '+esc(date(x.submitted_at))+'</small></div></div>').join(""):'<p class="fine">لا توجد تقارير ورديات مسجلة.</p>';
 const files=(d.files||[]).filter(f=>!project||!f.project_id||f.project_id===project);$("#teamKnowledgeFiles").innerHTML=files.length?files.map(f=>'<div class="item"><div><b>'+esc(f.filename)+'</b><small>'+esc(f.mime_type)+' • '+Math.max(1,Math.round((f.size_bytes||0)/1024))+' KB • '+esc(date(f.created_at))+'</small></div><span class="pill">'+(f.agent_id?"ملف موظف":f.project_id?"ملف مشروع":"ملف الشركة")+'</span></div>').join(""):'<p class="fine">لا توجد ملفات محفوظة لهذه الشركة أو المشروع حتى الآن.</p>';
}
async function loadTeamDashboard(requestedCompanyId){
 const status=$("#teamLinkStatus"),badge=$("#teamDbStatus");status.textContent="جارٍ الاتصال والتحقق من صلاحية الوصول...";badge.textContent="جارٍ التحقق";
 const base="";
 const call=async companyId=>{const r=await fetch(base+"/api/workforce",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify(companyId?{action:"bootstrap",companyId}:{action:"bootstrap"})});const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"فشل اتصال قاعدة بيانات الشركة");return d};
 try{
  let d=await call("");
  const companies=d.companies||[],select=$("#teamCompanySelect");
  select.innerHTML=companies.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join("")||'<option value="">لا توجد شركة مرتبطة بحسابك</option>';
  let chosen=requestedCompanyId||state.teamCompanyId||localStorage.getItem("sara_team_company_id")||"";
  if(!companies.some(x=>x.id===chosen))chosen=d.company?.id||companies[0]?.id||"";
  if(!chosen){state.teamCompanyId="";state.teamData=null;state.teamAgents=[];status.textContent="تم الاتصال بالخادم، لكن لا توجد شركة نشطة مرتبطة بحساب المالك. لم يتم إنشاء أي شركة.";badge.textContent="لا توجد شركة";renderTeamDashboard();return}
  select.value=chosen;
  if(d.company?.id!==chosen)d=await call(chosen);
  if(!d.ok||!d.company)throw new Error("لم يرجع الخادم بيانات الشركة المختارة");
  state.teamCompanyId=chosen;localStorage.setItem("sara_team_company_id",chosen);state.teamData=d;state.teamAgents=d.agents||[];
  const ps=$("#teamProjectSelect");ps.innerHTML='<option value="">كل مشاريع الشركة</option>'+(d.projects||[]).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join("");
  const saved=state.teamProjectId||localStorage.getItem("sara_team_project_id")||"";state.teamProjectId=(d.projects||[]).some(p=>p.id===saved)?saved:"";ps.value=state.teamProjectId;
  status.textContent="تم التحقق بنجاح • "+d.company.name+" • "+state.teamAgents.length+" موظف • البيانات محمّلة من قاعدة الشركة";
  badge.textContent="متصل بقاعدة الشركة";renderTeamDashboard();
 }catch(err){state.teamData=null;state.teamAgents=[];status.textContent="فشل التحقق: "+err.message;badge.textContent="الاتصال غير مؤكد";renderTeamDashboard();throw err}
}
function modal(title,fields,onSave){$("#editorTitle").textContent=title;$("#editorFields").innerHTML=fields;$("#editor").showModal();$("#cancelEdit").onclick=()=>$("#editor").close();$("#editorForm").onsubmit=async e=>{e.preventDefault();try{await onSave(new FormData($("#editorForm")));$("#editor").close();await refresh();toast("تم الحفظ في مساحة سارة الشخصية")}catch(err){toast(err.message)}}}async function localHash(pin,salt){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new Uint8Array(salt.match(/.{2}/g).map(x=>parseInt(x,16))),iterations:250000,hash:"SHA-256"},key,256);return [...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,"0")).join("")}async function createPin(){const p=prompt("أنشئ رمز PIN من 4 أرقام. لا ترسله لأحد.");if(!/^\d{4}$/.test(p||""))return toast("الرمز يجب أن يتكون من 4 أرقام");const salt=[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,"0")).join("");localStorage.setItem("sara_pin_salt",salt);localStorage.setItem("sara_pin_hash",await localHash(p,salt));toast("تم إعداد PIN محلياً");$("#pinGate").classList.add("hidden");$("#app").classList.remove("hidden");await refresh().catch(e=>toast(e.message))}async function gate(){const hash=localStorage.getItem("sara_pin_hash");$("#app").classList.add("hidden");$("#pinGate").classList.remove("hidden");if(!hash){$("#gateTitle").textContent="أنشئ رمز الخصوصية";$("#pinSubmit").classList.add("hidden");$("#pinSetup").classList.remove("hidden");$("#pinSetup").onclick=createPin;return}$("#gateTitle").textContent="أهلاً بعودتك";$("#pinSubmit").classList.remove("hidden");$("#pinSetup").classList.add("hidden");$("#pinSubmit").onclick=async()=>{const p=$("#pinInput").value;if(p.length!==4)return toast("أدخل 4 أرقام");if(await localHash(p,localStorage.getItem("sara_pin_salt"))===hash){$("#pinGate").classList.add("hidden");$("#app").classList.remove("hidden");$("#pinInput").value="";await refresh().catch(e=>toast(e.message))}else toast("رمز PIN غير صحيح")}}$("#lockNow").onclick=()=>gate();$("#changePin").onclick=async()=>{const old=localStorage.getItem("sara_pin_hash");if(old&&await localHash(prompt("أدخل PIN الحالي")||"",localStorage.getItem("sara_pin_salt"))!==old)return toast("PIN الحالي غير صحيح");await createPin()};document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{const target=$("#pane-"+b.dataset.tab);if(["chat","team"].includes(b.dataset.tab)){document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));document.querySelectorAll(".pane:not(.dashboard-visible)").forEach(x=>x.classList.remove("active"));target?.scrollIntoView({behavior:"smooth",block:"start"});return}document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));document.querySelectorAll(".pane:not(.dashboard-visible)").forEach(x=>x.classList.toggle("active",x.id==="pane-"+b.dataset.tab));target?.scrollIntoView({behavior:"smooth",block:"start"})});const chatInputEl=$("#chatInput");
if(chatInputEl){
 let typingTimer;
 chatInputEl.addEventListener("input",()=>{
  const value=chatInputEl.value.trim();
  if(!value){stageState("idle","سارة معاك دلوقتي");return}
  stageState("listening","سارة متابعة كلامك…");
  stageCaption("شايفة إنك بتكتب… خُد وقتك، أنا مركزة معاك.");
  if(window.SaraWorld){const room=window.SaraWorld.fromConversation(value);if(room)window.SaraWorld.go(room,false)}
  clearTimeout(typingTimer);typingTimer=setTimeout(()=>stageState("idle","سارة معاك دلوقتي"),1800);
 });
}
$("#todayLabel").textContent=new Date().toLocaleDateString("ar-EG",{dateStyle:"full"});$("#voiceInput").onclick=()=>{if(voiceMode){stopLiveVoice();return}const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR)return toast("المحادثة الصوتية المباشرة تحتاج Chrome أو Edge مع السماح بالميكروفون.");voiceMode=true;voiceBusy=false;voiceFinalIndex=0;startLiveRecognition()};$("#voiceOutput").onclick=()=>{const last=[...document.querySelectorAll(".bubble.sara")].pop();if(!last)return toast("لا يوجد رد للاستماع إليه");if(!("speechSynthesis"in window))return toast("النطق الصوتي غير مدعوم");speechSynthesis.cancel();const utter=new SpeechSynthesisUtterance(last.textContent);utter.lang="ar-EG";utter.rate=.80;utter.pitch=1.06;utter.volume=1;stageState("speaking","سارة بتتكلم بصوت هادي ودافئ…");utter.onend=()=>stageState("idle","سارة معاك دلوقتي");utter.onerror=()=>stageState("idle","سارة معاك دلوقتي");const voices=speechSynthesis.getVoices();const arabic=voices.filter(v=>/^ar([-_]|$)/i.test(v.lang));const egyptian=arabic.filter(v=>/^ar[-_]eg$/i.test(v.lang));const preferred=egyptian.find(v=>/female|hoda|salma|laila|layla|sara|sarah/i.test(v.name))||egyptian[0]||arabic.find(v=>/female|hoda|salma|laila|layla|sara|sarah/i.test(v.name))||arabic[0];if(preferred)utter.voice=preferred;speechSynthesis.speak(utter)};$("#chatForm").onsubmit=async e=>{e.preventDefault();const message=$("#chatInput").value.trim();if(!message)return;addBubble(message,"user");$("#chatInput").value="";$("#send").disabled=true;try{await streamChat(message)}catch(err){addBubble("حصلت مشكلة: "+err.message,"sara")}finally{$("#send").disabled=false;if(voiceMode&&voiceBusy&&!speechSynthesis.speaking){voiceBusy=false;startLiveRecognition()}}};$("#connectTeam").onclick=()=>loadTeamDashboard($("#teamCompanySelect").value||"").catch(err=>toast(err.message));
$("#teamKnowledgeInput").onchange=async e=>{
 const file=e.target.files?.[0];e.target.value="";if(!file)return;
 const allowed=["application/pdf","text/plain","text/markdown","text/csv","application/json","image/jpeg","image/png","image/webp"];
 if(!state.teamCompanyId)return toast("اختر شركة أولاً.");
 if(!allowed.includes(file.type))return toast("نوع الملف غير مدعوم.");
 if(file.size>2097152)return toast("الحد الأقصى لملف الشركة 2 ميجابايت.");
 try{
  const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=reject;reader.readAsDataURL(file)});
  await teamApi("knowledge.upload",{filename:file.name,mimeType:file.type,dataBase64:data,projectId:$("#teamProjectSelect").value||null});
  await loadTeamDashboard(state.teamCompanyId);toast("تم حفظ الملف في قاعدة بيانات الشركة.");
 }catch(err){toast("تعذر رفع ملف الشركة: "+err.message)}
};$("#dailyPlan").onclick=()=>{$("#chatInput").value="ابدئي جلسة تخطيط اليوم: راجعي مهامي ومواعيدي المحفوظة، رتبي الأولويات، واكتشفي التعارضات والمتأخرات، ثم اسأليني عن أي معلومات ناقصة.";$("#chatForm").requestSubmit()};$("#stagePlan").onclick=()=>$("#dailyPlan").click();$("#stageTask").onclick=()=>$("#newTask").click();$("#stageEvent").onclick=()=>$("#newEvent").click();$("#newTask").onclick=()=>modal("مهمة جديدة",'<div class="field"><label>عنوان المهمة</label><input name="title" required></div><div class="field"><label>تفاصيل</label><input name="details"></div><div class="field"><label>الأولوية</label><select name="priority"><option>عادية</option><option>عالية</option><option>عاجلة</option></select></div><div class="field"><label>موعد نهائي</label><input name="dueAt" type="datetime-local"></div>',async f=>api("task.create",{title:f.get("title"),details:f.get("details"),priority:f.get("priority"),dueAt:toISO(f.get("dueAt"))}));$("#newEvent").onclick=()=>modal("موعد جديد",'<div class="field"><label>عنوان الموعد</label><input name="title" required></div><div class="field"><label>تفاصيل</label><input name="details"></div><div class="field"><label>تاريخ ووقت البداية</label><input name="startsAt" type="datetime-local" required></div><div class="field"><label>النهاية</label><input name="endsAt" type="datetime-local"></div><div class="field"><label>النوع</label><select name="kind"><option>موعد</option><option>مكالمة</option><option>مهمة مجدولة</option><option>شخصي</option></select></div>',async f=>api("event.create",{title:f.get("title"),details:f.get("details"),startsAt:toISO(f.get("startsAt")),endsAt:toISO(f.get("endsAt")),kind:f.get("kind")}));$("#newMemory").onclick=()=>modal("معلومة شخصية",'<div class="field"><label>التصنيف</label><select name="category"><option>تفضيل</option><option>معلومة شخصية</option><option>هدف</option><option>روتين</option><option>ملاحظة</option></select></div><div class="field"><label>المعلومة</label><textarea name="content" required maxlength="2000"></textarea></div>',async f=>api("memory.add",{category:f.get("category"),content:f.get("content")}));$("#tasks").onchange=async e=>{const id=e.target.dataset.task;if(!id)return;try{await api("task.update",{id,status:e.target.value});await refresh();toast("تم تحديث حالة المهمة")}catch(err){toast(err.message)}};async function uploadFiles(input){
 const files=[...(input.files||[])];input.value="";
 if(!files.length)return;
 for(const file of files){
  if(file.size>3500000){toast("الحد الأقصى للملف 3.5 ميجابايت: "+file.name);continue}
  const allowed=["image/jpeg","image/png","image/webp","image/gif","application/pdf","text/plain","text/markdown","text/csv","application/json"];
  if(!allowed.includes(file.type)){toast("نوع الملف غير مدعوم: "+file.name);continue}
  try{
   const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(",")[1]);r.onerror=reject;r.readAsDataURL(file)});
   const result=await api("file.upload",{filename:file.name,mimeType:file.type,dataBase64:data});
   state.selectedFiles.push(result.file);renderSelectedFiles();toast("تم رفع "+file.name);
  }catch(err){toast("تعذر رفع "+file.name+": "+err.message)}
 }
 await refresh();
}
function renderSelectedFiles(){$("#selectedFiles").innerHTML=state.selectedFiles.map((f,i)=>'<span class="file-chip">'+esc(f.filename)+' <button type="button" data-unselect="'+i+'">×</button></span>').join("")}
$("#fileInput").onchange=e=>uploadFiles(e.target);
$("#fileInputLibrary").onchange=e=>uploadFiles(e.target);
$("#selectedFiles").onclick=e=>{const i=e.target.dataset.unselect;if(i!==undefined){state.selectedFiles.splice(Number(i),1);renderSelectedFiles()}};
$("#fileLibrary").onclick=async e=>{const id=e.target.dataset.deleteFile;if(!id)return;if(!confirm("حذف الملف نهائياً من مساحة سارة؟"))return;try{await api("file.delete",{id});state.selectedFiles=state.selectedFiles.filter(f=>f.id!==id);renderSelectedFiles();await refresh();toast("تم حذف الملف")}catch(err){toast(err.message)}};
$("#saveReply").onclick=()=>{const last=[...document.querySelectorAll(".bubble.sara")].pop();if(!last?.textContent.trim())return toast("لا يوجد رد لحفظه");const blob=new Blob(["# رد سارة\\n\\n"+last.textContent],{type:"text/markdown;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="sara-reply-"+new Date().toISOString().slice(0,10)+".md";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$("#exportSara").onclick=()=>{const b=new Blob([JSON.stringify(state.data,null,2)],{type:"application/json"}),u=URL.createObjectURL(b),a=document.createElement("a");a.href=u;a.download="sara-personal-data.json";a.click();URL.revokeObjectURL(u)};let idle;const resetIdle=()=>{clearTimeout(idle);idle=setTimeout(()=>{if(!$("#app").classList.contains("hidden"))gate()},300000)};["click","keydown","touchstart"].forEach(x=>document.addEventListener(x,resetIdle,{passive:true}));gate();
async function refreshProjectChoices(){
 const sel=$("#teamProjectSelect");if(!sel)return;
 const companyId=state.teamCompanyId;if(!companyId){sel.innerHTML='<option value="">كل مشاريع الشركة</option>';return;}
 try{
  const base="";
  const response=await fetch(base+"/api/workforce",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"bootstrap",companyId})});
  const data=await response.json();if(!response.ok)throw new Error(data.message||data.error);
  state.teamProjects=data.projects||[];
  sel.innerHTML='<option value="">كل مشاريع الشركة</option>'+state.teamProjects.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join("");
  const saved=state.teamProjectId||localStorage.getItem("sara_team_project_id")||"";
  state.teamProjectId=state.teamProjects.some(p=>p.id===saved)?saved:"";
  sel.value=state.teamProjectId;
 }catch(err){$("#teamLinkStatus").textContent="تعذر تحميل المشاريع: "+err.message;}
}
$("#teamCompanySelect").addEventListener("change",e=>{state.teamProjectId="";localStorage.removeItem("sara_team_project_id");loadTeamDashboard(e.target.value).catch(err=>toast(err.message));});
$("#teamProjectSelect").addEventListener("change",e=>{state.teamProjectId=e.target.value||"";if(state.teamProjectId)localStorage.setItem("sara_team_project_id",state.teamProjectId);else localStorage.removeItem("sara_team_project_id");renderTeamDashboard();});
$("#teamAgentsList").addEventListener("click",async e=>{const b=e.target.closest("[data-team-chat]");if(!b)return;$("#teamChatAgent").value=b.dataset.teamChat;$("#teamAgentChatMessages").innerHTML="";state.activeTeamAgent=b.dataset.teamChat;try{const d=await teamApi("agent.history",{agentId:state.activeTeamAgent});$("#teamAgentChatMessages").innerHTML=(d.messages||[]).map(m=>'<div class="bubble '+(m.sender_type==="user"?"user":"sara")+'">'+esc(m.content)+'</div>').join("")||'<p class="fine">لا توجد محادثة سابقة لهذا الموظف.</p>';}catch(err){toast(err.message)}});
 $("#teamChatAgent").addEventListener("change",async e=>{state.activeTeamAgent=e.target.value;$("#teamAgentChatMessages").innerHTML="";if(!state.activeTeamAgent)return;try{const d=await teamApi("agent.history",{agentId:state.activeTeamAgent});$("#teamAgentChatMessages").innerHTML=(d.messages||[]).map(m=>'<div class="bubble '+(m.sender_type==="user"?"user":"sara")+'">'+esc(m.content)+'</div>').join("")||'<p class="fine">ابدأ محادثة مع الموظف.</p>';}catch(err){toast(err.message)}});
 $("#teamAgentChatForm").onsubmit=async e=>{e.preventDefault();const agentId=$("#teamChatAgent").value,message=$("#teamChatInput").value.trim();if(!agentId||!message)return;$("#teamChatSend").disabled=true;$("#teamAgentChatMessages").insertAdjacentHTML("beforeend",'<div class="bubble user">'+esc(message)+'</div>');$("#teamChatInput").value="";try{const d=await teamApi("agent.chat",{agentId,message});$("#teamAgentChatMessages").insertAdjacentHTML("beforeend",'<div class="bubble sara">'+esc(d.answer||"")+'</div>');}catch(err){$("#teamAgentChatMessages").insertAdjacentHTML("beforeend",'<div class="bubble sara">'+esc("تعذر الرد: "+err.message)+'</div>')}finally{$("#teamChatSend").disabled=false}};
 $("#teamTasksList").addEventListener("click",async e=>{const b=e.target.closest("[data-team-run]");if(!b)return;b.disabled=true;b.textContent="جارٍ التشغيل...";try{const d=await teamApi("task.run",{id:b.dataset.teamRun});addBubble("نتيجة تشغيل الموظف:\n"+d.answer,"sara");await loadTeamDashboard(state.teamCompanyId);}catch(err){toast(err.message);b.disabled=false;b.textContent="إعادة المحاولة"}});
 loadTeamDashboard().catch(err=>console.warn("Team database check failed",err));})();