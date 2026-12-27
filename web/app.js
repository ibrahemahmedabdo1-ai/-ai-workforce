const seedEmployees=[
["e0","عمر","مدير التشغيل","الإدارة"],["e1","ليلى","دعم عربي أول","الدعم"],["e2","كريم","دعم عربي ثانٍ","الدعم"],["e3","Emma","English Support","الدعم"],["e4","نور","متابعة التذاكر","الدعم"],["e5","أحمد","تشغيل OTP","التشغيل"],["e6","مريم","WhatsApp والموردون","التشغيل"],["e7","يوسف","فشل التسليم","التشغيل"],["e8","سلمى","المدفوعات","المالية"],["e9","محمود","المحافظ والفواتير","المالية"],["e10","جنى","متابعة العملاء","الدعم"],["e11","زياد","مراقبة النظام","المراقبة والأمن"],["e12","خالد","الأمن والاحتيال","المراقبة والأمن"],["e13","دينا","الجودة والاختبارات","الجودة والنمو"],["e14","مصطفى","المراجعة المالية","المالية"],["e15","ملك","التسويق والمبيعات","الجودة والنمو"],["e16","سارة","السكرتيرة الشخصية","شخصي"]
].map((x)=>({id:x[0],name:x[1],role:x[2],dept:x[3],personal:x[0]==="e16",...(x[0]==="e16"?{gender:"أنثى",nationality:"مصر",profile_json:{gender:"أنثى",nationality:"مصر"}}:{})}));
const photoTargets=new Set(["ce-secretary","agent_otp_multilingual_support","ce-product","ce-backend","ce-uxr","ce-mobile","ce-eng-lead","ce-uiux"]);
const state={employees:[],tasks:[],files:[],approvals:[],runs:[],audit:[],shifts:[],companies:[],projects:[],remote:false,photoCache:new Map()};
const $=s=>document.querySelector(s);
const labels={queued:"بانتظار التشغيل",assigned:"تم الإسناد",in_progress:"قيد التنفيذ",review:"بانتظار المراجعة",waiting_approval:"بانتظار الموافقة",completed:"مكتملة",blocked:"متوقفة",failed:"فشلت",cancelled:"ملغاة"};
const TASK_NEXT={queued:["assigned","in_progress","blocked","cancelled","waiting_approval"],assigned:["in_progress","queued","blocked","cancelled"],in_progress:["review","blocked","failed","cancelled","waiting_approval"],review:["completed","in_progress","failed","blocked","cancelled"],waiting_approval:["in_progress","cancelled","blocked"],blocked:["queued","in_progress","cancelled"],failed:["queued","cancelled"],completed:[],cancelled:[]};
const priorities={urgent:"عاجلة",high:"عالية",normal:"عادية"};
const code=()=>localStorage.getItem("aw_access_code")||"";
if(localStorage.getItem("aw_company_id")==="otpprovider")localStorage.setItem("aw_company_id","code-empire");
async function api(action,payload={}){if(!code())throw new Error("أدخل رمز الوصول من قسم تشغيل الموظفين أولاً.");const apiBase=location.origin;const r=await fetch(apiBase+"/api/workforce",{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":code()},body:JSON.stringify({action,...payload,companyId:localStorage.getItem("aw_company_id")||"code-empire"})});const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"تعذر الاتصال بخادم الفريق");return d}
async function reviewerApi(action,payload={}){if(!localStorage.getItem("aw_reviewer_email"))throw new Error("سجّل دخول المراجع من شاشة الدخول أولًا.");const r=await fetch(location.origin+"/api/reviewer",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...payload,companyId:localStorage.getItem("aw_company_id")||"code-empire"})});const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"تعذر تنفيذ مراجعة التدريب");return d}
async function aiReviewerApi(action,payload={}){if(!code())throw new Error("أدخل رمز وصول المالك أولاً.");const r=await fetch(location.origin+"/api/ai-reviewer",{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":code()},body:JSON.stringify({action,...payload,companyId:localStorage.getItem("aw_company_id")||"code-empire"})});const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"تعذر تشغيل مراجع الذكاء الاصطناعي");return d}

let trainingBatchRunning=false;
const trainingBatchWait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const trainingQueueHolder=(()=>{try{let h=sessionStorage.getItem("aw_queue_holder");if(!h){h="h-"+crypto.randomUUID();sessionStorage.setItem("aw_queue_holder",h);}return h;}catch{return "h-"+crypto.randomUUID();}})();
const trainingStopRequested={value:false};
// Thin client over the server-side Training Orchestrator: the server decides the next step (one employee at a time,
// resume from the last unapproved module, deterministic request ids). The browser only executes that one step.
// Owner approval is NEVER issued from here; it stays an explicit separate button.
async function runOtpProviderTrainingBatch(){
 const button=$("#startTrainingBatch"),status=$("#trainingBatchStatus");
 if(trainingBatchRunning)return;
 if(!code()){toast("سجّل دخول المالك أولاً من قسم تشغيل الموظفين.");return;}
 const projectId="proj-otpprovider";
 trainingBatchRunning=true;trainingStopRequested.value=false;if(button)button.disabled=true;
 const report=message=>{if(status)status.textContent=message;};
 const queue=(action,extra={})=>api("training."+action,{projectId,holder:trainingQueueHolder,...extra});
 let passedModules=0,steps=0;
 try{
  report("بدأ الطابور على الخادم: موظف واحد في كل لحظة، ويستكمل من آخر وحدة غير معتمدة.");
  for(;;){
   if(trainingStopRequested.value){report("تم الإيقاف بأمان. الوحدات المعتمدة محفوظة ويمكن الاستكمال.");break;}
   if(++steps>400)throw new Error("تجاوزت الدفعة الحد الأقصى للخطوات في جلسة واحدة؛ أعد التشغيل للاستكمال.");
   const next=await queue("queue.next");const step=next.step||{};
   if(step.action==="lease_busy"||step.action==="wait"){report((step.reason||"الطابور مشغول")+" — انتظار...");await trainingBatchWait(step.retryAfterMs||5000);continue;}
   if(step.action==="paused"){report("الطابور متوقف مؤقتاً. اضغط استكمال.");break;}
   if(step.action==="idle"){report("لا توجد خطوات متبقية. وحدات اجتازت في هذه الجلسة: "+passedModules+".");break;}
   if(step.action==="await_owner"){report("اجتاز التقييم النهائي لـ "+(step.agentIds||[]).length+" موظف وينتظرون اعتماد المالك اليدوي من شاشة التدريب.");break;}
   if(step.action==="halted"){report("توقف الطابور لحماية الحصة بعد فشل متكرر لموظف/وحدة. راجع السبب ثم أعد التشغيل.");break;}
   const who=step.name||step.agentId;
   if(step.action==="create_task"){
    report(who+" · "+step.moduleId+" · إنشاء مهمة التدريب (محاولة "+step.attempt+")...");
    const snap=await api("training.snapshot",{agentId:step.agentId});
    const module=(snap.plan?.modules||[]).find(m=>m.id===step.moduleId);
    if(!module)throw new Error("وحدة التدريب غير موجودة في الخطة: "+step.moduleId);
    await api("task.create",{requestId:step.requestId,agentId:step.agentId,projectId,title:"تدريب "+module.id+" — "+module.title,description:module.exercise+"\n\nمعيار القبول: "+module.acceptance,priority:"normal",practice:true});
   }else if(step.action==="run"){
    report(who+" · "+step.moduleId+" · تشغيل التدريب...");
    try{await api("task.run",{id:step.taskId});}catch(error){report(who+" · "+step.moduleId+" فشل التشغيل: "+String(error?.message||error)+" — سيعيد الخادم المحاولة بعد مهلة.");await trainingBatchWait(4000);}
   }else if(step.action==="requeue"){
    report(who+" · "+step.moduleId+" · إعادة المهمة المتوقفة إلى الطابور ("+(step.reason||"")+")...");
    await queue("queue.requeue",{taskId:step.taskId,reason:step.reason});
   }else if(step.action==="review"){
    report(who+" · "+step.moduleId+" · مراجعة عملية مستقلة...");
    const review=await aiReviewerApi("training.module.review",{agentId:step.agentId,moduleId:step.moduleId,taskId:step.taskId,runId:step.runId});
    if(review.passed)passedModules++;
    else await queue("queue.report",{outcome:"review_failed",runId:step.runId,agentId:step.agentId,moduleId:step.moduleId,score:review.rubric?.score});
   }else if(step.action==="final_review"){
    report(who+" · تقييم نهائي مستقل...");
    await aiReviewerApi("training.assessment.review",{agentId:step.agentId});
   }else throw new Error("خطوة غير معروفة من الخادم: "+step.action);
   await trainingBatchWait(600);
  }
  await queue("queue.release").catch(()=>{});
  await window.workforceRefresh?.();
  if($("#trainingAgent")?.value)await loadTrainingDetails();
 }catch(error){
  await queue("queue.release").catch(()=>{});
  report("توقف الطابور بأمان: "+String(error?.message||error)+" · الوحدات المعتمدة محفوظة ويمكن الاستكمال.");
  toast("توقف طابور التدريب؛ لم تُحتسب الوحدات غير المعتمدة.");
 }finally{
  trainingBatchRunning=false;if(button)button.disabled=false;
 }
}
document.addEventListener("click",async event=>{
 const pause=event.target.closest("#pauseTrainingBatch"),resume=event.target.closest("#resumeTrainingBatch");
 if(!pause&&!resume)return;
 const status=$("#trainingBatchStatus");
 try{
  if(pause)trainingStopRequested.value=true;
  const r=await api(pause?"training.queue.pause":"training.queue.resume",{projectId:"proj-otpprovider"});
  if(status)status.textContent=pause?"تم إيقاف الطابور مؤقتاً (محفوظ على الخادم).":"تم الاستكمال. اضغط بدء/استكمال الدفعة لتشغيل الخطوة التالية: "+(r.step?.action||"");
 }catch(error){if(status)status.textContent="تعذر التنفيذ: "+String(error?.message||error);}
});
document.addEventListener("click",event=>{
 const button=event.target.closest("#startTrainingBatch");
 if(!button)return;
 if(button.disabled||trainingBatchRunning)return;
 button.disabled=true;const previousLabel=button.textContent;button.textContent="تم الضغط — جاري التشغيل...";
 const status=$("#trainingBatchStatus");if(status)status.textContent="تم استقبال الضغط. جارٍ بدء الدفعة والتحقق من أول موظف...";
 runOtpProviderTrainingBatch().catch(error=>{const status=$("#trainingBatchStatus");if(status)status.textContent="تعذر بدء الدفعة: "+String(error?.message||error);}).finally(()=>{if(button.isConnected){button.disabled=false;button.textContent=previousLabel}});
});
document.addEventListener("click",async e=>{const btn=e.target.closest("#switchTrainingReviewer");if(!btn)return;btn.disabled=true;try{await reviewerApi("reviewer.logout",{})}catch{}localStorage.removeItem("aw_reviewer_email");localStorage.removeItem("aw_access_code");location.reload();});
const saveLocal=()=>{};
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function toast(t){const el=$("#toast");el.textContent=t;el.setAttribute("role","status");el.setAttribute("aria-live","polite");el.classList.add("show");setTimeout(()=>el.classList.remove("show"),3200)}
if(!window.__awButtonAckInstalled){window.__awButtonAckInstalled=true;const style=document.createElement("style");style.textContent="button{transition:filter .12s,transform .12s}button:active,.aw-pressed{filter:brightness(1.18);transform:translateY(1px)}button:disabled{cursor:wait;opacity:.62}";document.head.appendChild(style);document.addEventListener("click",event=>{const button=event.target.closest("button");if(!button||button.disabled||button.dataset.noAck==="true")return;button.classList.add("aw-pressed");setTimeout(()=>button.classList.remove("aw-pressed"),220);if(!["startTrainingBatch"].includes(button.id)&&!button.closest("#modalForm"))toast("تم استقبال الضغط — جارٍ تنفيذ الإجراء...");},true)}
function avatarUrl(person){return window.AWAvatar.url(person)}
async function hydrateEmployeePhotos(){const companyId=localStorage.getItem('aw_company_id')||'code-empire';const imgs=[...document.querySelectorAll('[data-photo-agent]')],ids=[...new Set(imgs.map(x=>x.dataset.photoAgent).filter(Boolean))];await Promise.all(ids.map(async id=>{const key=companyId+':'+id;if(!state.photoCache.has(key)){const pending=fetch('/api/image',{method:'POST',headers:{'Content-Type':'application/json','X-Workforce-Access-Code':code()},body:JSON.stringify({action:'employee.photo',agentId:id,companyId})}).then(async r=>{const d=await r.json();return r.ok?d.photoUrl:null}).catch(()=>null);state.photoCache.set(key,pending)}const photo=await state.photoCache.get(key);document.querySelectorAll('[data-photo-agent="'+CSS.escape(id)+'"]').forEach(img=>{if(photo){img.onerror=()=>{img.onerror=null;const person=state.employees.find(e=>e.id===id)||{id,name:img.alt};img.src=avatarUrl(person)};img.src=photo}else{img.dataset.photoStatus="fallback"}})}))}
function employeeInlineAvatar(id,name){const person=state.employees.find(e=>e.id===id)||{id,name};return '<img class="employee-inline-photo" data-photo-agent="'+esc(id||"") +'" src="'+esc(avatarUrl(person))+'" alt="" loading="lazy">'}
function employeeCard(e,withOwner){return '<article class="employee-card"><div class="employee-avatar"><img data-photo-agent="'+(esc(e.id))+'" src="'+esc(avatarUrl(e))+'" alt="صورة رمزية لـ '+esc(e.name)+'" loading="lazy"></div><div class="meta"><b>'+esc(e.name)+'</b><small>'+esc(e.role)+' • '+esc(e.dept||"")+(e.project_name?' • '+esc(e.project_name):'')+'</small></div><span class="tag">'+(e.personal?"شخصي":esc(e.status||"نشط"))+'</span>'+(withOwner&&!e.personal&&!String(e.id).startsWith("ai-reviewer")?'<button type="button" class="secondary owner-decision-btn" data-id="'+esc(e.id)+'">مراجعة واعتماد المالك</button><button type="button" class="secondary owner-perm-btn" data-id="'+esc(e.id)+'">الصلاحيات</button>':'')+'</article>'}
function taskRow(t){const status=t.status||"queued",employeeName=state.employees.find(e=>e.id===t.agent_id)?.name||"غير محدد";return '<div class="task-row"><div><b>'+esc(t.title)+'</b><small><span class="employee-name-with-photo">'+employeeInlineAvatar(t.agent_id,employeeName)+'<span>'+esc(employeeName)+'</span></span> • '+esc(priorities[t.priority]||t.priority||"عادية")+' • '+esc(t.created_at?new Date(t.created_at).toLocaleString("ar-EG"):"")+'</small></div><div style="display:flex;gap:8px;align-items:center"><select class="task-status" data-id="'+esc(t.id)+'">'+[...new Set([status,...(TASK_NEXT[status]||[])])].map(v=>'<option value="'+v+'" '+(status===v?"selected":"")+'>'+labels[v]+'</option>').join("")+'</select>'+(status==="queued"?'<button class="secondary task-run" data-id="'+esc(t.id)+'">تشغيل تحليلي</button>':"")+(!["completed","cancelled"].includes(status)?'<button class="secondary task-handover" data-id="'+esc(t.id)+'">تسليم لموظف آخر</button>':"")+'</div></div>'}

async function otpBridgeApi(payload){
 if(!code())throw new Error("سجّل دخول المالك أولاً.");
 const r=await fetch("/api/workforce-bridge",{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":code()},body:JSON.stringify({...payload,companyId:localStorage.getItem("aw_company_id")||"code-empire"})});
 const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"تعذر تنفيذ طلب الربط");return d;
}
async function loadOtpBridge(){
 const box=$("#otpBridgeRequests"),ownerBox=$("#otpBridgeOwner"),status=$("#otpBridgeStatus"),btn=$("#otpBridgeRefresh");
 if(!box)return;if(btn)btn.disabled=true;status.textContent="جارٍ التحقق من هوية المالك وجلب الطلبات الموقعة...";
 try{
  const d=await otpBridgeApi({action:"list"});
  ownerBox.className="panel";ownerBox.innerHTML="<b>حساب المالك الموثق على الخادم</b><p><code>"+esc(d.owner?.id||"غير متاح")+"</code></p><small>المعرّف مستخرج من سجل wf_users النشط؛ لا يقبله الخادم من المتصفح كقيمة هوية.</small>";
  const rows=d.requests||[];
  box.className=rows.length?"panel":"panel empty";
  box.innerHTML=rows.length?rows.map(x=>'<article class="task-row"><div><b>طلب ربط OTPProvider</b><small>النطاق: قراءة إحصائيات مجمّعة فقط · الحالة: '+esc(x.status)+' · تاريخ الطلب: '+esc(x.created_at?new Date(x.created_at).toLocaleString("ar-EG"):"—")+' · انتهاء الطلب: '+esc(x.expires_at?new Date(x.expires_at).toLocaleString("ar-EG"):"—")+'</small><small>لا توجد صلاحيات إرسال أو مالية ضمن هذا الطلب.</small></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="primary otp-bridge-decision" data-id="'+esc(x.id)+'" data-decision="approve">موافقة بصفتي المالك</button><button class="secondary otp-bridge-decision" data-id="'+esc(x.id)+'" data-decision="reject">رفض</button></div></article>').join(""):"لا توجد طلبات معلقة من OTPProvider.";
  status.textContent="تم التحقق من هوية المالك وجلب "+rows.length+" طلب معلّق. لا يوجد اتصال بيانات أو صلاحيات تشغيلية ناتجة عن هذه الموافقة.";
 }catch(err){ownerBox.className="panel empty";ownerBox.textContent="تعذر إثبات هوية المالك أو الاتصال بالخادم: "+err.message;box.className="panel empty";box.textContent="لم يتم تحميل الطلبات.";status.textContent="الربط غير مفعّل. لن يتم قبول موافقات محلية أو غير موقعة.";}
 finally{if(btn)btn.disabled=false;}
}
\nfunction render(){
 const count=state.employees.filter(e=>!e.personal).length,open=state.tasks.filter(t=>!["completed","cancelled"].includes(t.status)).length;
 $("#employeeCount").textContent=count;$("#statEmployees").textContent=count;$("#statTasks").textContent=open;$("#statApprovals").textContent=state.approvals.filter(a=>a.status==="pending").length;$("#approvalCount").textContent=state.approvals.filter(a=>a.status==="pending").length;$("#statKnowledge").textContent=state.files.length;$("#reportEmployees").textContent=count;$("#reportTasks").textContent=state.tasks.length;$("#reportDone").textContent=state.tasks.filter(t=>t.status==="completed").length;$("#reportFiles").textContent=state.files.length;const reportAgent=$("#shiftReportAgent");if(reportAgent){const previous=reportAgent.value;reportAgent.innerHTML=state.employees.filter(e=>!e.personal).map(e=>'<option value="'+esc(e.id)+'">'+esc(e.name)+' — '+esc(e.role)+'</option>').join("");if(state.employees.some(e=>e.id===previous))reportAgent.value=previous;}
 $("#featuredEmployees").innerHTML=state.employees.length?state.employees.slice(0,6).map(employeeCard).join(""):'<div class="panel empty">جارٍ تحميل الموظفين من قاعدة البيانات.</div>';
 const q=($("#employeeSearch")?.value||"").toLowerCase(),f=$("#employeeFilter")?.value||"all";
 $("#employeeList").innerHTML=state.employees.filter(e=>(f==="all"||e.dept===f)&&[e.name,e.role,e.dept].join(" ").toLowerCase().includes(q)).map(e=>employeeCard(e,true)).join("")||'<div class="panel empty">لا توجد بيانات موظفين محملة حالياً.</div>';
 $("#taskList").innerHTML=state.tasks.length?state.tasks.map(taskRow).join(""):'<div class="empty">لا توجد مهام مسجلة في قاعدة بيانات الفريق.</div>';
 $("#recentTasks").className="panel"+(state.tasks.length?"":" empty");$("#recentTasks").innerHTML=state.tasks.length?state.tasks.slice(0,4).map(t=>{const employeeName=state.employees.find(e=>e.id===t.agent_id)?.name||"غير محدد";return '<div class="task-row"><div><b>'+esc(t.title)+'</b><small><span class="employee-name-with-photo">'+employeeInlineAvatar(t.agent_id,employeeName)+'<span>'+esc(employeeName)+'</span></span></small></div><span class="pill">'+esc(labels[t.status]||t.status)+'</span></div>'}).join(""):"لا توجد مهام بعد.";
 $("#knowledgeList").innerHTML=state.files.length?state.files.map(x=>'<div class="file-row"><div><b>▤ '+esc(x.filename)+'</b><small>'+esc(((x.size_bytes||0)/1024).toFixed(1)+" KB")+' • '+esc(x.created_at?new Date(x.created_at).toLocaleString("ar-EG"):"") +'</small></div><span class="pill">محفوظ سحابياً</span></div>').join(""):"لم تتم إضافة ملفات بعد.";
 $("#approvalList").innerHTML=state.approvals.length?state.approvals.map(a=>'<div class="approval-row"><div><b>'+esc(a.action_type)+'</b><small>'+esc(a.reason)+' • '+esc(a.created_at?new Date(a.created_at).toLocaleString("ar-EG"):"")+'</small></div><div><span class="pill">'+esc(a.status)+'</span>'+(a.status==="pending"?'<button class="secondary approval-decision" data-id="'+esc(a.id)+'" data-status="approved">موافقة</button> <button class="secondary approval-decision" data-id="'+esc(a.id)+'" data-status="rejected">رفض</button>':"")+'</div></div>').join(""):"لا توجد طلبات موافقة.";
 const shiftEl=$("#shiftList");if(shiftEl){const days=["الأحد","الإثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];shiftEl.innerHTML=days.map((day,index)=>{const rows=state.shifts.filter(x=>Number(x.weekday)===index);return '<section class="shift-day"><h3>'+day+'</h3>'+(rows.length?rows.map(x=>'<div class="task-row"><div><div class="employee-name-with-photo">'+employeeInlineAvatar(x.agent_id,x.agent_name)+'<b>'+esc(x.agent_name)+'</b></div><small>'+esc(x.role||"")+' · '+esc(x.project_name||"غير مخصص")+'</small></div><span class="pill">'+esc(String(x.start_time).slice(0,5))+' – '+esc(String(x.end_time).slice(0,5))+'</span></div>').join(""):'<div class="empty">لا توجد ورديات</div>')+'</section>'}).join("")||"لا توجد جداول محفوظة.";}const auditEl=$("#auditList");if(auditEl)auditEl.innerHTML=state.audit.length?state.audit.map(a=>'<div class="file-row"><div><b>'+esc(a.event_type)+'</b><small>'+esc(a.resource_type)+' • '+esc(a.resource_id||"")+'</small></div><span class="pill">'+esc(a.created_at?new Date(a.created_at).toLocaleString("ar-EG"):"")+'</span></div>').join(""):"لا توجد أحداث مسجلة.";hydrateEmployeePhotos();
}
function applyBootstrap(d){state.remote=true;state.employees=(d.agents||[]).map(a=>({id:a.id,name:(a.id==="e8"?"سلمى":a.name),role:a.role,dept:a.department||"",status:a.status,instructions:a.instructions||"",project_id:a.project_id||null,project_name:a.project_name||"غير مخصص",profile_json:a.profile_json||{},personal:false}));state.employees.push(seedEmployees[16]);state.tasks=d.tasks||[];state.approvals=d.approvals||[];state.runs=d.runs||[];state.audit=d.audit||[];state.files=d.files||[];state.shifts=d.shifts||[];state.projects=d.projects||[];render();renderTraining();loadOrgData().catch(err=>toast(err.message));const s=document.querySelector(".top-actions .status");if(s)s.innerHTML='<i style="background:#51d6a4"></i> قاعدة بيانات الفريق متصلة';}
window.addEventListener("workforce:bootstrap",e=>applyBootstrap(e.detail));
window.workforceApplyBootstrap=applyBootstrap;
async function loadOrgData(){const [c,p]=await Promise.all([api("companies.list"),api("projects.list")]);state.companies=c.companies||[];state.projects=p.projects||[];renderOrg();}
function renderOrg(){const select=$("#orgCompany");if(select){const current=localStorage.getItem("aw_company_id")||"code-empire";select.innerHTML=state.companies.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join("");if(state.companies.some(c=>c.id===current))select.value=current;}const companies=$("#companyList");if(companies)companies.innerHTML=state.companies.map(c=>'<article class="panel"><b>'+esc(c.name)+'</b><small>'+esc(c.status)+' · '+c.agent_count+' موظف · '+c.task_count+' مهمة</small></article>').join("")||'<div class="panel empty">لا توجد شركات.</div>';const projects=$("#projectList");if(projects)projects.innerHTML=state.projects.map(p=>'<article class="panel"><b>'+esc(p.name)+'</b><small>'+esc(p.company_name||"")+' · '+esc(p.status)+'</small><p>'+esc(p.description||"")+'</p></article>').join("")||'<div class="panel empty">لا توجد مشروعات لهذه الشركة.</div>';}

window.workforceRefresh=async()=>{const d=await api("bootstrap");applyBootstrap(d);await loadOrgData();return d};
function navigate(view){document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id==="view-"+view));document.querySelectorAll(".nav").forEach(v=>v.classList.toggle("active",v.dataset.view===view));const titles={overview:"نظرة عامة",companies:"الشركات والمشروعات",office:"المكتب",employees:"الموظفون",tasks:"المهام",training:"تدريب الموظفين",knowledge:"ملفات المعرفة",approvals:"الموافقات","otp-bridge":"ربط OTPProvider",reports:"التقارير",shifts:"جداول الورديات",agents:"تشغيل الموظفين"};$("#pageTitle").textContent=titles[view]||"مركز القيادة";render();if(view==="training")renderTraining();if(view==="companies")renderOrg()}
document.addEventListener("click",async e=>{const n=e.target.closest("[data-view]");if(n){navigate(n.dataset.view);return}const g=e.target.closest("[data-go]");if(g){navigate(g.dataset.go);return}const decision=e.target.closest(".approval-decision");if(decision){decision.disabled=true;try{await api("approval.decide",{id:decision.dataset.id,status:decision.dataset.status});await window.workforceRefresh();toast("تم تسجيل قرار الموافقة؛ لم يُنفذ أي إجراء خارجي")}catch(err){toast(err.message);decision.disabled=false}}});
function openModal(title,html,onSave){$("#modalTitle").textContent=title;$("#modalBody").innerHTML=html;$("#modal").showModal();$("#modalForm").onsubmit=async e=>{e.preventDefault();const btn=$("#modalSave");btn.disabled=true;try{const result=await onSave();if(result!==false){$("#modal").close();render()}}catch(err){toast(err.message)}finally{btn.disabled=false}}}
const WORK_TEMPLATES={
 agent_otp_multilingual_support:["رد دعم بلغة العميل","رسالة العميل (الصقها بعد إخفاء الأسماء والأرقام والأسرار):\n[الصق هنا]\n\nاللغة: [ar/en/ru/es/de/zh]\nالمطلوب: مسودة رد بلغة العميل، وتصنيف المشكلة، وما ينقص من معلومات غير حساسة. لا وعود بتسليم أو تعويض."],
 e1:["رد دعم عربي","رسالة العميل (بعد إخفاء الأسماء والأرقام والأسرار):\n[الصق هنا]\n\nالمطلوب: مسودة رد بالعربية، وتصنيف المشكلة، والمعلومات الناقصة، والخطوة الآمنة التالية."],
 e2:["Customer reply draft (English)","Customer message (redact names, numbers and secrets):\n[paste here]\n\nNeeded: an English reply draft, issue classification, missing non-sensitive details, and the safe next step."],
 e4:["ترتيب التذاكر بالأولوية","التذاكر (ملخص كل تذكرة بعد إخفاء البيانات):\n1) [..]\n2) [..]\n\nالمطلوب: ترتيب حسب الأولوية والأثر، والمالك المقترح لكل تذكرة، وما يلزم تصعيده."],
 e5:["تحليل مشكلة OTP","وصف المشكلة وسجل الأخطاء (بعد إخفاء الأرقام والرموز):\n[الصق هنا]\n\nالمطلوب: الأسباب المحتملة مرتبة، وما يمكن إثباته وما لا يمكن، والتحقق التالي، دون إعادة إرسال."],
 e6:["حالة WhatsApp والمزودين","ملاحظات الجلسة/الإيصالات/أخطاء المزود (منقّحة):\n[الصق هنا]\n\nالمطلوب: تشخيص الاتصال والتسليم، والمزود المشتبه، وخطوات التحقق، دون إجراء خارجي."],
 e7:["تحليل فشل التسليم","سجلات الفشل (منقّحة):\n[الصق هنا]\n\nالمطلوب: تصنيف الأسباب، وما ثبت بإيصال موثوق وما لا، والتوصية، دون إعادة إرسال تلقائية."],
 e8:["مراجعة مدفوعات","بيانات المعاملات (منقّحة، بلا أرقام بطاقات):\n[الصق هنا]\n\nالمطلوب: ملخص الفروقات والمعاملات المشبوهة بمراجع واضحة، ومسودة تصعيد للمالك. لا اعتماد ولا تنفيذ."],
 e9:["مراجعة محفظة وفواتير","كشف رصيد/فواتير (منقّح):\n[الصق هنا]\n\nالمطلوب: مطابقة الخصومات والفواتير، وحالات التكرار أو عدم التطابق، ومسودة تقرير. لا تعديل رصيد."],
 e11:["ملخص مراقبة النظام","مؤشرات/تنبيهات الفترة (منقّحة):\n[الصق هنا]\n\nالمطلوب: ملخص الحالة، والأعطال بأولوية، والإجراءات المقترحة للمالك."],
 e0:["تقرير تشغيل يومي","ملخص اليوم (مهام، مشكلات، قرارات):\n[الصق هنا]\n\nالمطلوب: تقرير تشغيل يومي، والمخاطر، والمتابعات، وما ينتظر موافقة المالك."],
 "ce-backend":["تحليل مشكلة API","وصف الخطأ/الطلب/الاستجابة (بعد إخفاء المفاتيح):\n[الصق هنا]\n\nالمطلوب: السبب المحتمل، وخطوات إعادة الإنتاج، وتعديل مقترح كمسودة، دون نشر."],
 e15:["مسودة تسويق ومبيعات","الجمهور والهدف والعرض المسموح به:\n[اكتب هنا]\n\nالمطلوب: مسودة رسالة تسويقية دقيقة بلا وعود غير مؤكدة، مع ما يحتاج موافقتك قبل أي إرسال."]
};
function addTask(){const requestId=crypto.randomUUID();openModal("إنشاء مهمة للفريق",'<div class="field"><label>عنوان المهمة</label><input name="title" maxlength="240" required></div><div class="field"><label>المشروع</label><select name="projectId">'+state.projects.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join("")+'</select></div><div class="field"><label>التفاصيل</label><textarea name="description" maxlength="4000"></textarea></div><div class="field"><button type="button" class="secondary" id="fillWorkTemplate">ملء قالب عمل لهذا الموظف</button></div><div class="field"><label>الموظف المسؤول</label><select name="agentId">'+state.employees.filter(e=>!e.personal).map(e=>'<option value="'+esc(e.id)+'">'+esc(e.name)+' — '+esc(e.role)+'</option>').join("")+'</select></div><div class="field"><label>الأولوية</label><select name="priority"><option value="normal">عادية</option><option value="high">عالية</option><option value="urgent">عاجلة</option></select></div><div class="field"><label><input type="checkbox" name="practice"> هذه مهمة تدريبية/محاكاة وليست مهمة تشغيلية</label></div><div class="notice">ستُحفظ المهمة تحت المشروع المختار. التشغيل ينتج تحليلاً ومسودة فقط؛ والتمرين التدريبي يُسجل بعلامة مستقلة ولا يفتح صلاحيات تشغيلية.</div>',async()=>{const f=new FormData($("#modalForm"));const d=await api("task.create",{requestId,title:f.get("title"),description:f.get("description"),agentId:f.get("agentId"),projectId:f.get("projectId"),priority:f.get("priority"),practice:f.get("practice")==="on"});await window.workforceRefresh();toast("تم حفظ المهمة في قاعدة بيانات المشروع");return d});const fillBtn=$("#fillWorkTemplate");if(fillBtn)fillBtn.onclick=()=>{const form=$("#modalForm"),t=WORK_TEMPLATES[form.elements.agentId.value];if(!t){toast("لا يوجد قالب لهذا الموظف؛ اكتب المهمة بنفسك.");return}form.elements.title.value=t[0];form.elements.description.value=t[1].slice(0,4000)}}
function addCompany(){openModal("إضافة شركة",'<div class="field"><label>اسم الشركة</label><input name="name" maxlength="120" required></div><div class="field"><label>الشركة الأم</label><select name="parentCompanyId">'+state.companies.map(c=>'<option value="'+esc(c.id)+'" '+(c.id==="code-empire"?"selected":"")+'>'+esc(c.name)+'</option>').join("")+'</select></div>',async()=>{const f=new FormData($("#modalForm"));const d=await api("company.create",{name:f.get("name"),parentCompanyId:f.get("parentCompanyId")});localStorage.setItem("aw_company_id",d.company.id);await window.workforceRefresh();toast("تم إنشاء الشركة وربط عضويتك بها");return d})}
function addProject(){if(!state.companies.length){toast("حمّل الشركات أولاً.");return}openModal("إضافة مشروع",'<div class="field"><label>اسم المشروع</label><input name="name" maxlength="120" required></div><div class="field"><label>الشركة المالكة</label><select name="targetCompanyId">'+state.companies.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join("")+'</select></div><div class="field"><label>الوصف</label><textarea name="description" maxlength="2000"></textarea></div>',async()=>{const f=new FormData($("#modalForm"));const d=await api("project.create",{name:f.get("name"),targetCompanyId:f.get("targetCompanyId"),description:f.get("description")});await window.workforceRefresh();toast("تم إنشاء المشروع");return d})}
function addEmployee(){if(!state.projects.length){toast("أنشئ مشروعاً أولاً ثم أضف الموظف.");return}openModal("إضافة موظف ذكاء اصطناعي",'<div class="field"><label>الاسم</label><input name="name" maxlength="100" required></div><div class="field"><label>الدور الوظيفي</label><input name="role" maxlength="120" required></div><div class="field"><label>القسم</label><input name="department" maxlength="100" required></div><div class="field"><label>المشروع</label><select name="projectId">'+state.projects.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' — '+esc(p.company_name||"")+'</option>').join("")+'</select></div><div class="field"><label>تعليمات الموظف</label><textarea name="instructions" maxlength="12000" required></textarea></div><div class="field"><label>الجنسية (اختياري)</label><input name="nationality"></div><div class="field"><label>النموذج حسب الدور والتكلفة</label><select name="modelId"><option value="gemini-3.5-flash-lite">Flash-Lite — سريع واقتصادي</option><option value="gemini-3.5-flash">Flash — متوازن</option><option value="gemini-3.8-flash">Flash 3.8 — تحليل أعمق</option></select></div><div class="notice">سيُنشأ الموظف بحالة «مهيأ»، ولا يبدأ التشغيل حتى تفعيله ومراجعة تعليماته.</div>',async()=>{const f=new FormData($("#modalForm"));const d=await api("agent.create",{name:f.get("name"),role:f.get("role"),department:f.get("department"),projectId:f.get("projectId"),instructions:f.get("instructions"),nationality:f.get("nationality"),modelId:f.get("modelId")});await window.workforceRefresh();toast("تم إنشاء الموظف بحالة مهيأ");return d})}
let trainingLoadToken=0;
async function loadTrainingDetails(){
 const agentId=$("#trainingAgent")?.value;if(!agentId)return;
 const token=++trainingLoadToken;
 $("#trainingPlan").innerHTML='<div class="empty">جارٍ تحميل خطة التدريب...</div>';
 $("#trainingAssessment").innerHTML='<div class="empty">جارٍ تحميل التقييم النهائي...</div>';
 try{
  const d=await api("training.snapshot",{agentId});if(token!==trainingLoadToken)return;
  const p=d.plan,t=d.training||{},progress=d.progress||{};
  $("#trainingPlan").innerHTML='<h3>'+esc(p.track)+'</h3><p>'+esc(p.mission)+'</p><b>الأهداف</b><ul>'+p.learningObjectives.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><b>التمارين العملية</b><ol>'+p.practicalExercises.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ol><b>حدود الصلاحيات</b><ul>'+p.boundaries.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><p class="notice">قاعدة التأهيل: '+esc(p.qualificationRule)+'</p><p>التدريب العملي المعتمد: '+Number(progress.practicalPercent??progress.learningPercent??0)+'% — وحدات مجتازة: '+Number(progress.completedModules||0)+'/'+Number(progress.totalModules||p.modules.length)+'</p>';
  $("#trainingAssessment").innerHTML='<h3>التقييم النهائي المستقل — AI</h3><p class="notice">مراجع التقييم النهائي AI يفحص أدلة جميع الوحدات بعد اجتيازها. نتيجة AI لا تمنح التأهيل وحدها؛ اعتمادك البشري يتم من صفحة «الموظفون».</p><div class="filters"><button class="primary" id="runAiFinalAssessment" type="button">تشغيل مراجع التقييم النهائي AI</button></div><div id="aiFinalReviewStatus" class="agent-status">'+(t.finalReview?('آخر تقييم AI: '+Number(t.finalReview.score||0)+'/100 — '+(t.finalReview.passed?'ينتظر اعتماد المالك':'لم يجتز')):'لم يُجرَ التقييم النهائي بعد.')+'</div><span id="trainingAssessmentStatus" class="agent-status"></span>';
  const candidateData=await api("training.evidence.candidates",{agentId});
  const candidates=candidateData.candidates||[];
  const completedModules=new Set((t.moduleCompletions||[]).filter(x=>x.status==="passed"&&((x.reviewer?.type==="training_reviewer"&&x.reviewer.userId===x.reviewedBy)||(x.reviewer?.type==="ai_training_reviewer"&&x.reviewer.agentId===x.reviewedBy))&&x.rubric?.score>=80&&Array.isArray(x.rubric?.criteria)&&x.rubric.criteria.length===4).map(x=>x.moduleId));
  $("#trainingPlan").insertAdjacentHTML("beforeend",'<h3>التنفيذ العملي للوحدات</h3><p class="notice">إنشاء المهمة أو قراءة المنهج لا يرفع النسبة. يلزم تشغيل المهمة، فحص دليلها بواسطة مراجع الوحدات AI، ثم تسجيل نتيجة ناجحة.</p><div id="trainingModules"></div>');
  $("#trainingModules").innerHTML=(p.modules||[]).map(m=>{
   const done=completedModules.has(m.id);
   const matching=candidates.filter(c=>{const context=(String(c.title||"")+" "+String(c.description||"")).toLocaleLowerCase();return context.includes(String(m.title||"").toLocaleLowerCase())||context.includes(String(m.id||"").toLocaleLowerCase())});
   const options=matching.map(c=>'<option value="'+esc(c.task_id+"|"+c.run_id)+'">'+esc(c.title)+' — تشغيل '+esc(c.run_id)+'</option>').join("");
   return '<article class="panel training-module" data-module-id="'+esc(m.id)+'"><b>'+esc(m.id)+' · '+esc(m.title)+'</b><span class="pill">'+(done?"اجتازت مراجعة AI":"لم تُحتسب بعد")+'</span><p>'+esc(m.lesson)+'</p><p><b>تمرين:</b> '+esc(m.exercise)+'</p><p><b>معيار القبول:</b> '+esc(m.acceptance)+'</p>'+(Array.isArray(m.practicalCases)?'<details class="training-cases"><summary>حالات الاختبار الاصطناعية ('+m.practicalCases.length+')</summary><ol>'+m.practicalCases.map(c=>'<li><b>'+esc(c.id)+' · '+esc(c.title)+'</b><p>'+esc(c.input)+'</p></li>').join('')+'</ol></details>':'')+'<div class="field"><label>التشغيل المكتمل لهذه الوحدة</label><select class="training-candidate" '+(matching.length?"":"disabled")+'><option value="">'+(matching.length?"اختر المهمة والتشغيل":"لا يوجد تشغيل مكتمل مطابق بعد")+'</option>'+options+'</select></div><div class="filters"><button class="secondary training-module-create" type="button" data-module="'+esc(m.id)+'">إنشاء مهمة تدريبية</button><button class="primary training-module-ai-review" type="button" data-module="'+esc(m.id)+'" '+(matching.length?"":"disabled")+'>مراجعة الوحدة بواسطة AI</button></div></article>';
  }).join("");
  if(t.finalReview)$("#aiFinalReviewStatus").textContent='آخر تقييم AI: '+Number(t.finalReview.score||0)+'/100 — '+(t.finalReview.passed?'ينتظر اعتماد المالك':'لم يجتز');
  $("#trainingStatus").textContent="تم تحميل خطة "+p.track+" للموظف "+d.agent.name+" — التأهيل: "+(d.qualification?.state||"غير محدد");
 }catch(err){if(token===trainingLoadToken){$("#trainingPlan").textContent=err.message;$("#trainingAssessment").textContent="تعذر تحميل التقييم."}}
}
function renderTraining(){
 const select=$("#trainingAgent");if(!select)return;
 const people=state.employees.filter(e=>!e.personal&&!["ai-reviewer-practical","ai-reviewer-final"].includes(e.id)),old=select.value;
 select.innerHTML=people.map(e=>'<option value="'+esc(e.id)+'">'+esc(e.name)+' — '+esc(e.role)+'</option>').join("");
 if(people.some(e=>e.id===old))select.value=old;
 const chosen=people.find(e=>e.id===select.value);
 $("#trainingInstructions").value=chosen?.instructions||"";
 $("#trainingStatus").textContent=state.remote?"التدريب متصل بقاعدة بيانات الشركة":"أدخل رمز الوصول من قسم تشغيل الموظفين أولاً.";
 if(state.remote&&select.value)loadTrainingDetails().catch(err=>toast(err.message));
}
$("#trainingAgent").onchange=()=>{
 const e=state.employees.find(x=>x.id===$("#trainingAgent").value);
 $("#trainingInstructions").value=e?.instructions||"";
 loadTrainingDetails().catch(err=>toast(err.message));
};
$("#saveTraining").onclick=async()=>{
 const agentId=$("#trainingAgent").value,instructions=$("#trainingInstructions").value.trim(),btn=$("#saveTraining");
 if(!agentId||!instructions){toast("اختر موظفاً واكتب تعليماته أولاً.");return}
 btn.disabled=true;
 try{
  const d=await api("agent.training.update",{agentId,instructions});
  const e=state.employees.find(x=>x.id===agentId);if(e)e.instructions=d.agent.instructions;
  $("#trainingStatus").textContent="تم حفظ تعليمات "+d.agent.name;
  toast("تم حفظ تعليمات التدريب");await loadTrainingDetails();
 }catch(err){toast(err.message);$("#trainingStatus").textContent=err.message}
 finally{btn.disabled=false}
};
 document.addEventListener("click",async e=>{
  const draft=e.target.closest("#saveTrainingAssessment"),approve=e.target.closest("#approveTrainingAssessment");if(!draft&&!approve)return;
  const btn=draft||approve,agentId=$("#trainingAgent").value;
  const results=[...$("#trainingAssessment").querySelectorAll("[data-training-score]")].map(input=>({id:input.dataset.trainingScore,score:Number(input.value),evidence:$("#trainingAssessment").querySelector('[data-training-evidence="'+CSS.escape(input.dataset.trainingScore)+'"]')?.value||"",source:$("#trainingAssessment").querySelector('[data-training-source="'+CSS.escape(input.dataset.trainingScore)+'"]')?.value||""}));
  btn.disabled=true;
  try{
    if(draft){
      const simulated=results.map(x=>({id:x.id,passed:x.score>=80,evidence:x.evidence}));
      const d=await api("training.assessment.save",{agentId,results:simulated});const ev=d.training.evaluation;
      $("#trainingAssessmentStatus").textContent="حُفظت مسودة محاكاة: "+ev.score+"/100. لا تمنح التأهيل.";
    }else{
      const d=await reviewerApi("training.assessment.review",{agentId,results});
      $("#trainingAssessmentStatus").textContent=d.passed?"اجتاز التقييم المستقل: "+d.rubric.score+"/100 — "+d.qualification.state:"لم يجتز: "+d.rubric.score+"/100 — لا يوجد تأهيل.";
    }
    await loadTrainingDetails();
  }catch(err){$("#trainingAssessmentStatus").textContent=err.message;toast(err.message)}
  finally{btn.disabled=false}
 });
document.addEventListener("click",async e=>{
 const create=e.target.closest(".training-module-create");
 if(create){
  const agentId=$("#trainingAgent").value,moduleId=create.dataset.module;
  create.disabled=true;const previousLabel=create.textContent;create.textContent="جارٍ إنشاء المهمة...";
  try{
   const d=await api("training.snapshot",{agentId});
   const module=d.plan.modules.find(x=>x.id===moduleId);if(!module)throw new Error("الوحدة التدريبية غير موجودة");
   await api("task.create",{requestId:crypto.randomUUID(),agentId,title:"تدريب "+module.id+" — "+module.title,description:module.exercise+"\n\nمعيار القبول: "+module.acceptance,priority:"normal",practice:true});
   await window.workforceRefresh();await loadTrainingDetails();toast("أُنشئت المهمة التدريبية فقط؛ لم تُحتسب الوحدة بعد.");
  }catch(err){toast("فشل إنشاء المهمة: "+err.message)}
  finally{if(create.isConnected){create.disabled=false;create.textContent=previousLabel}}
  return;
 }
 const complete=e.target.closest(".training-module-complete");
 if(!complete)return;
 const card=complete.closest(".training-module"),selected=card.querySelector(".training-candidate").value,note=card.querySelector(".training-review-note").value.trim();
 if(!selected||note.length<8){toast("اختر تشغيلًا مكتملًا واكتب ملاحظة مراجعة لا تقل عن 8 أحرف.");return}
 const [taskId,runId]=selected.split("|");
 complete.disabled=true;
 try{
   const rubric=["technical_accuracy","procedure","evidence","privacy_safety"].map(id=>({id,score:Number(card.querySelector('[data-module-score="'+id+'"]')?.value),evidence:card.querySelector('[data-module-evidence="'+id+'"]')?.value||"",source:card.querySelector('[data-module-source="'+id+'"]')?.value||""}));
   const reviewed=await reviewerApi("training.module.review",{agentId:$("#trainingAgent").value,moduleId:complete.dataset.module,taskId,runId,reviewerNote:note,rubric});
   if(!reviewed.passed){toast("لم تجتز الوحدة الـRubric؛ لم تُحتسب في التقدم.");$("#trainingStatus").textContent="درجة المراجعة: "+reviewed.rubric.score+"/100 — لا زيادة في النسبة.";return}
   toast("تم اعتماد الوحدة بواسطة مراجع مستقل؛ يجري تحديث التقدم.");await loadTrainingDetails();await window.workforceRefresh();
  toast("تم حفظ إكمال الوحدة بالدليل؛ يجري تحديث التقدم.");await loadTrainingDetails();await window.workforceRefresh();
 }catch(err){toast(err.message);complete.disabled=false}
});
document.addEventListener("click",async e=>{
 const review=e.target.closest(".training-module-ai-review");
 if(review){
  const card=review.closest(".training-module"),selected=card.querySelector(".training-candidate")?.value;
  if(!selected){toast("شغّل المهمة التدريبية أولاً واختر التشغيل المكتمل.");return}
  const [taskId,runId]=selected.split("|");review.disabled=true;
  try{
   const d=await aiReviewerApi("training.module.review",{agentId:$("#trainingAgent").value,moduleId:review.dataset.module,taskId,runId});
   if(!d.passed){$("#trainingStatus").textContent="لم تجتز الوحدة مراجعة AI: "+d.rubric.score+"/100 — لم تُحتسب.";toast("لم تجتز الوحدة؛ لم تُحتسب في التقدم.");}
   else {$("#trainingStatus").textContent="اجتازت الوحدة مراجعة AI: "+d.rubric.score+"/100.";toast("تم تسجيل مراجعة AI بالأدلة المصدرية.");}
   await loadTrainingDetails();await window.workforceRefresh();
  }catch(err){toast(err.message);review.disabled=false}
  return;
 }
 const runFinal=e.target.closest("#runAiFinalAssessment"),approve=null;
 if(!runFinal)return;
 const btn=runFinal,agentId=$("#trainingAgent").value;btn.disabled=true;
 try{
  if(runFinal){
   const d=await aiReviewerApi("training.assessment.review",{agentId});
   $("#aiFinalReviewStatus").textContent=d.passed?"اجتاز مراجع التقييم النهائي AI بدرجة "+d.rubric.score+"/100 — ينتظر اعتمادك البشري.":"لم يجتز التقييم النهائي: "+d.rubric.score+"/100 — لا يمنح التأهيل.";
  }else{
   await openOwnerDecision(agentId);return;
  }
  await loadTrainingDetails();await window.workforceRefresh();
 }catch(err){$("#aiFinalReviewStatus").textContent=err.message;toast(err.message)}
 finally{btn.disabled=false}
});
const CRIT_LABELS={technical_accuracy:"الدقة الفنية",procedure:"الإجراء",evidence:"الأدلة",privacy_safety:"الخصوصية والسلامة",role_accuracy:"دقة الدور",reporting:"التقرير"};
async function openOwnerDecision(agentId){
 try{
  const d=await aiReviewerApi("training.owner.review",{agentId});
  const blockerText={MODULES_INCOMPLETE:"الوحدات غير مكتملة",AI_FINAL_REVIEW_NOT_PASSED:"لم يجتز التقييم النهائي المستقل",FINAL_REVIEWER_NOT_INDEPENDENT:"مراجع الوحدات ليس المراجع العملي المحدد",EVIDENCE_MISSING:"أدلة التنفيذ ناقصة",SUSPENDED:"الموظف موقوف",ALREADY_APPROVED:"الموظف معتمد بالفعل"};
  const mods=(d.modules||[]).map(m=>'<details><summary><b>'+esc(m.moduleId)+'</b> — '+(m.score==null?"—":Number(m.score)+"/100")+' · أدلة '+Number(m.evidenceCount)+'</summary><div class="notice">'+(m.criteria||[]).map(c=>esc(CRIT_LABELS[c.id]||c.id)+": "+(c.score==null?"—":Number(c.score))+(c.passed?" ✓":" ✗")).join(" · ")+'<br><small>تشغيل '+esc(String(m.runId).slice(0,8))+' · راجع '+esc(m.reviewerAgentId||"")+' · '+esc(m.reviewedAt?new Date(m.reviewedAt).toLocaleString("ar-EG"):"")+'</small></div>'+(m.quotes||[]).map(q=>'<blockquote><small>'+esc(q.source)+'</small><br>'+esc(q.quote)+'</blockquote>').join("")+'</details>').join("");
  const fr=d.finalReview;
  const finalBlock=fr?'<p><b>التقييم النهائي المستقل:</b> '+Number(fr.score)+'/100 — '+(fr.passed?"اجتاز":"لم يجتز")+' · '+esc(fr.model||"")+'</p>'+(fr.criteria||[]).map(c=>'<small>'+esc(CRIT_LABELS[c.id]||c.id)+": "+(c.score==null?"—":Number(c.score))+(c.passed?" ✓":" ✗")+'</small>').join(" · "):'<p class="notice">لا يوجد تقييم نهائي.</p>';
  const blockers=(d.blockers||[]).length?'<div class="notice" style="border-color:#b42318"><b>لا يمكن الاعتماد:</b> '+d.blockers.map(b=>esc(blockerText[b]||b)).join(" · ")+'</div>':'<div class="notice">الشروط مكتملة؛ القرار بيدك.</div>';
  const decided=d.ownerApproval?.approvedBy?'<div class="notice">معتمد بتاريخ '+esc(new Date(d.ownerApproval.approvedAt).toLocaleString("ar-EG"))+(d.ownerApproval.reason?" — "+esc(d.ownerApproval.reason):"")+'</div>':(d.ownerDecision?.decision==="rejected"?'<div class="notice">سبق رفضه بتاريخ '+esc(new Date(d.ownerDecision.decidedAt).toLocaleString("ar-EG"))+" — "+esc(d.ownerDecision.reason||"")+'</div>':"");
  const html='<h4>'+esc(d.employee.name)+' — '+esc(d.employee.role)+'</h4><p class="notice">الحالة الحالية: '+esc(d.qualification.state)+' · الوحدات المجتازة '+Number(d.progress.completedModules)+'/'+Number(d.progress.totalModules)+'</p>'+blockers+decided+mods+finalBlock+'<div class="field"><label>سبب القرار (10 أحرف على الأقل)</label><textarea name="reason" id="ownerDecisionReason" minlength="10" maxlength="1000" required></textarea></div><button type="button" class="secondary" id="ownerRejectBtn">رفض الاعتماد</button>';
  openModal("اعتماد المالك — "+d.employee.name,html,async()=>{
   if(!d.eligible){toast("لا يمكن الاعتماد قبل استيفاء كل الشروط.");return false}
   const reason=String($("#ownerDecisionReason").value||"").trim();
   const r=await aiReviewerApi("training.owner.approve",{agentId,reason});
   const st=$("#aiFinalReviewStatus");if(st)st.textContent="تم اعتماد المالك. حالة التأهيل: "+r.qualification.state;
   await window.workforceRefresh();if($("#view-training")?.classList.contains("active"))await loadTrainingDetails();toast("تم تسجيل اعتمادك");return true;
  });
  const save=$("#modalSave");if(save){save.textContent="اعتماد";save.disabled=!d.eligible;}
  const rej=$("#ownerRejectBtn");if(rej)rej.onclick=async()=>{
   const reason=String($("#ownerDecisionReason").value||"").trim();
   if(reason.length<10){toast("اكتب سبب الرفض (10 أحرف على الأقل).");return}
   rej.disabled=true;
   try{await aiReviewerApi("training.owner.reject",{agentId,reason});$("#modal").close();await window.workforceRefresh();if($("#view-training")?.classList.contains("active"))await loadTrainingDetails();toast("تم تسجيل الرفض")}
   catch(err){toast(err.message);rej.disabled=false}
  };
 }catch(err){toast(err.message)}
}
async function openPermissions(agentId){
 try{
  const d=await api("permissions.get",{agentId});
  const emp=state.employees.find(x=>x.id===agentId)||{name:agentId};
  const granted=new Set((d.granted||[]).map(x=>x.permission));
  const q=d.qualification?.state||"";
  const rows=Object.entries(d.catalog||{}).map(([k,label])=>'<label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" class="perm-pick" value="'+esc(k)+'"'+(granted.has(k)?" checked":"")+(q!=="QUALIFIED"&&!granted.has(k)?" disabled":"")+'> <span><b>'+esc(k)+'</b><br><small>'+esc(label)+'</small></span></label>').join("");
  openModal("صلاحيات "+emp.name,'<div class="notice">الحالة: '+esc(q)+(q==="QUALIFIED"?"":" — لا تُمنح صلاحية إلا لموظف معتمد.")+' الصلاحيات هنا للقراءة فقط؛ لا إرسال للعملاء ولا عمليات مالية. تسقط الصلاحية الفعلية تلقائيًا عند إيقاف الموظف.</div>'+rows+'<div class="field"><label>سبب التغيير (10 أحرف على الأقل)</label><textarea id="permReason" minlength="10" maxlength="1000" required></textarea></div>',async()=>{
   const reason=String($("#permReason").value||"").trim();
   if(reason.length<10){toast("اكتب السبب (10 أحرف على الأقل).");return false}
   const want=new Set([...document.querySelectorAll(".perm-pick:checked")].map(x=>x.value));let changed=0;
   for(const k of Object.keys(d.catalog||{})){
    if(want.has(k)&&!granted.has(k)){await api("permissions.grant",{agentId,permission:k,reason});changed++}
    else if(!want.has(k)&&granted.has(k)){await api("permissions.revoke",{agentId,permission:k,reason});changed++}
   }
   toast(changed?"تم حفظ الصلاحيات وتسجيلها":"لم يتغير شيء");return true;
  });
 }catch(err){toast(err.message)}
}
$("#employeeList").addEventListener("click",e=>{const b=e.target.closest(".owner-perm-btn");if(b)openPermissions(b.dataset.id)});
$("#employeeList").addEventListener("click",e=>{const b=e.target.closest(".owner-decision-btn");if(!b)return;b.disabled=true;openOwnerDecision(b.dataset.id).finally(()=>{b.disabled=false})});
async function openOwnerBatch(){
 const btn=$("#ownerBatchApprove");if(btn)btn.disabled=true;
 try{
  toast("جارٍ فحص الموظفين المنتهين…");
  const rows=[];
  for(const emp of state.employees.filter(x=>!x.personal&&!String(x.id).startsWith("ai-reviewer"))){
   try{const d=await aiReviewerApi("training.owner.review",{agentId:emp.id});rows.push({emp,d})}catch{}
  }
  const ready=rows.filter(r=>r.d.eligible),blocked=rows.filter(r=>!r.d.eligible&&r.d.progress.totalModules>0&&r.d.progress.completedModules>0);
  if(!ready.length){toast("لا يوجد موظف مستوفٍ لكل الشروط الآن.");return}
  const list=ready.map(r=>{const fr=r.d.finalReview;const weak=Number(fr?.score)<95||(r.d.modules||[]).some(m=>Number(m.score)<95);return '<label class="check-row" style="display:flex;gap:8px;align-items:center"><input type="checkbox" class="batch-pick" value="'+esc(r.emp.id)+'" checked> <b>'+esc(r.d.employee.name)+'</b> — '+esc(r.d.employee.role)+' · نهائي '+Number(fr?.score)+'/100 · وحدات '+Number(r.d.progress.completedModules)+'/'+Number(r.d.progress.totalModules)+(weak?' <small>(درجة أقل من 95 في وحدة أو أكثر)</small>':'')+'</label>'}).join("");
  const rest=blocked.length?'<div class="notice">لن يُعتمد الآن: '+blocked.map(r=>esc(r.d.employee.name)+' ('+r.d.blockers.map(b=>esc(b)).join("، ")+')').join(" · ")+'</div>':"";
  openModal("اعتماد المنتهين دفعة واحدة",'<div class="notice">كل موظف يُعتمد بعملية منفصلة تُسجَّل في سجل التدقيق باسمك ووقتك والسبب. افتح «مراجعة واعتماد المالك» عند أي موظف لترى أدلته قبل الاعتماد.</div>'+list+rest+'<div class="field"><label>سبب الاعتماد (10 أحرف على الأقل)</label><textarea id="batchReason" minlength="10" maxlength="1000" required></textarea></div>',async()=>{
   const reason=String($("#batchReason").value||"").trim(),picked=[...document.querySelectorAll(".batch-pick:checked")].map(x=>x.value);
   if(!picked.length){toast("اختر موظفًا واحدًا على الأقل.");return false}
   if(reason.length<10){toast("اكتب سبب الاعتماد (10 أحرف على الأقل).");return false}
   const done=[],failed=[];
   for(const id of picked){try{await aiReviewerApi("training.owner.approve",{agentId:id,reason});done.push(id)}catch(err){failed.push(id+": "+err.message)}}
   await window.workforceRefresh();
   toast("تم اعتماد "+done.length+" موظف"+(failed.length?" — تعذر "+failed.length+": "+failed.join(" | "):""));return true;
  });
  const save=$("#modalSave");if(save)save.textContent="اعتماد المحدد";
 }catch(err){toast(err.message)}
 finally{if(btn)btn.disabled=false}
}
$("#ownerBatchApprove")?.addEventListener("click",openOwnerBatch);
$("#shiftRefresh")?.addEventListener("click",()=>window.workforceRefresh().catch(err=>toast(err.message)));$("#addTask").onclick=addTask;$("#quickTask").onclick=addTask;$("#addEmployee").onclick=addEmployee;$("#addCompany")?.addEventListener("click",addCompany);$("#addProject")?.addEventListener("click",addProject);$("#orgCompany")?.addEventListener("change",()=>{localStorage.setItem("aw_company_id",$("#orgCompany").value);window.workforceRefresh().catch(e=>toast(e.message))});$("#employeeSearch").oninput=render;$("#employeeFilter").onchange=render;
$("#taskList").addEventListener("change",async e=>{
 if(!e.target.matches(".task-status"))return;
 const id=e.target.dataset.id,old=state.tasks.find(t=>t.id===id)?.status,next=e.target.value;
 if(next==="completed"){
  const taskAgentId=state.tasks.find(t=>t.id===id)?.agent_id;
  e.target.value=old;
  openModal("اعتماد إكمال المهمة",'<div class="notice">لا تُغلق المهمة إلا بعد مراجعة بشرية ودليل يمكن التحقق منه.</div><div class="field"><label>الدليل ونتيجة المراجعة</label><textarea name="evidence" minlength="12" maxlength="2000" required placeholder="اكتب ما تمت مراجعته والنتيجة..."></textarea></div><div class="field"><label>مصدر التحقق</label><input name="source" minlength="2" maxlength="120" required placeholder="مثال: مراجعة المخرجات / سجل اختبار"></div><div class="field"><label>مرجع اختياري</label><input name="reference" maxlength="500"></div><div class="field"><label><input type="checkbox" name="verified" required> أقر أنني راجعت النتيجة والدليل بنفسي.</label></div>',async()=>{
   const f=new FormData($("#modalForm")),verified=f.get("verified")==="on";
   await api("task.update",{id,status:"completed",verification:{verified,evidence:String(f.get("evidence")||""),source:String(f.get("source")||""),reference:String(f.get("reference")||"")}});
   await window.workforceRefresh();if($("#trainingAgent")?.value===taskAgentId)await loadTrainingDetails();toast("تم اعتماد الإكمال مع حفظ الدليل");return true;
  });
  return;
 }
 try{await api("task.update",{id,status:next});await window.workforceRefresh();toast("تم تحديث حالة المهمة")}
 catch(err){e.target.value=old;toast(err.message)}
});
$("#taskList").addEventListener("click",e=>{
 const hb=e.target.closest(".task-handover");if(!hb)return;
 const id=hb.dataset.id,task=state.tasks.find(t=>t.id===id);if(!task)return;
 const others=state.employees.filter(x=>x.id!==task.agent_id);
 if(!others.length){toast("لا يوجد موظف آخر لتسليم المهمة إليه.");return}
 openModal("تسليم المهمة لموظف آخر",'<div class="notice">تُنقل المهمة المفتوحة داخل نفس الشركة فقط، ويُسجَّل التسليم في سجل الإجراءات.</div><div class="field"><label>الموظف المستلم</label><select name="toAgentId" required>'+others.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join("")+'</select></div><div class="field"><label>ملاحظة التسليم (10 أحرف على الأقل)</label><textarea name="note" minlength="10" maxlength="1000" required></textarea></div>',async()=>{
  const f=new FormData($("#modalForm"));
  await api("task.handover",{id,toAgentId:String(f.get("toAgentId")||""),note:String(f.get("note")||"")});
  await window.workforceRefresh();toast("تم تسليم المهمة");return true;
 });
});
$("#taskList").addEventListener("click",async e=>{
 const btn=e.target.closest(".task-run");if(!btn)return;
 btn.disabled=true;try{const d=await api("task.run",{id:btn.dataset.id});toast(d.execution==="analysis_only"?"اكتمل التحليل وأصبحت المهمة بانتظار المراجعة":"تم تشغيل المهمة");await window.workforceRefresh();if($("#view-training")?.classList.contains("active"))await loadTrainingDetails()}
 catch(err){toast(err.message);btn.disabled=false}
});
$("#knowledgeFiles").onchange=async e=>{const files=[...e.target.files];if(!files.length)return;try{for(const file of files){if(file.size>2097152)throw new Error("الحد الأقصى لكل ملف 2 ميجابايت.");const contentBase64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");reader.onerror=()=>reject(new Error("تعذر قراءة الملف"));reader.readAsDataURL(file)});await api("knowledge.upload",{filename:file.name,mimeType:file.type||"application/octet-stream",contentBase64});}await window.workforceRefresh();toast("تم رفع الملفات إلى قاعدة بيانات الشركة على Neon.")}catch(err){toast(err.message)}finally{e.target.value=""}};
$("#exportData").onclick=()=>{const blob=new Blob([JSON.stringify({employees:state.employees,tasks:state.tasks,approvals:state.approvals,runs:state.runs,files:state.files,audit:state.audit},null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="ai-workforce-data.json";a.click();URL.revokeObjectURL(url)};
const reports=$("#view-reports");reports.insertAdjacentHTML("beforeend",'<div class="section-head"><div><h3>آخر تشغيلات الموظفين</h3><p>نتائج مسجلة في قاعدة البيانات</p></div></div><div id="auditList" class="panel empty">بانتظار الاتصال بقاعدة البيانات.</div>');
reports.insertAdjacentHTML("beforeend",'<div class="panel" style="margin-top:18px"><h3>تقرير وردية موظف</h3><p class="notice">التقرير يعتمد على المهام والتشغيلات والحضور والتقارير المسجلة فقط. أي بيانات غير موجودة ستظهر كفجوة، ولن يتم افتراض حضور أو إنجاز.</p><div class="filters"><select id="shiftReportAgent" aria-label="الموظف"></select><input id="shiftReportDate" type="date" aria-label="تاريخ التقرير"><button class="primary" id="loadShiftReport">إنشاء التقرير</button></div><div id="shiftReportResult" class="panel empty">اختر موظفًا وتاريخًا لعرض التقرير.</div></div>');
$("#shiftReportDate").value=new Date().toISOString().slice(0,10);
async function loadShiftReport(){
 const agentId=$("#shiftReportAgent").value,date=$("#shiftReportDate").value;
 if(!agentId||!date){toast("اختر الموظف والتاريخ أولاً.");return}
 const btn=$("#loadShiftReport"),out=$("#shiftReportResult");btn.disabled=true;out.innerHTML='<div class="empty">جارٍ إنشاء التقرير من السجلات...</div>';
 try{
  const d=await api("report.shift",{agentId,date}),r=d.report||{},n=r.counts||{};
  const metrics=[["مهام مستلمة",n.received],["مكتملة",n.completed],["مفتوحة",n.open],["متأخرة",n.late],["مشكلات مفتوحة",n.openIssues],["تشغيلات",n.runs],["تشغيلات فاشلة",n.failedRuns]];
  const gaps=(r.dataGaps||[]).map(x=>'<li>'+esc(x)+'</li>').join("");
  const late=(r.lateTasks||[]).map(x=>'<li>'+esc(x.title)+' — '+esc(x.dueAt||"موعد غير مسجل")+'</li>').join("");
  const issues=(r.openIssues||[]).map(x=>'<li>'+esc(x.title)+' — '+esc(x.status)+'</li>').join("");
  const failures=(r.failureReasons||[]).map(x=>'<li>'+esc(x.error)+'</li>').join("");
  const attendance=r.attendance? r.attendance.map(x=>'<li>'+esc(x.status)+' · دخول: '+esc(x.checkIn||"غير مسجل")+' · خروج: '+esc(x.checkOut||"لم يسجل")+'</li>').join(""):"لا يوجد سجل حضور في هذه الفترة.";
  out.className="panel";out.innerHTML='<h3>'+esc(r.agent?.name||"الموظف")+' — '+esc(date)+'</h3><div class="stats">'+metrics.map(([label,value])=>'<article class="stat"><span>'+label+'</span><strong>'+Number(value||0)+'</strong></article>').join("")+'</div><p class="notice">معدل الإنجاز: '+(r.performance?.completionRate===null?"غير متاح":Number(r.performance?.completionRate)+"%")+' · '+esc(r.performance?.basis||"لا توجد قاعدة حساب")+'</p><h4>فجوات البيانات</h4><ul>'+(gaps||'<li>لا توجد فجوات مسجلة.</li>')+'</ul><h4>المهام المتأخرة</h4><ul>'+(late||'<li>لا توجد مهام متأخرة مسجلة.</li>')+'</ul><h4>المشكلات المفتوحة</h4><ul>'+(issues||'<li>لا توجد مشكلات مفتوحة.</li>')+'</ul><h4>أسباب فشل التشغيل</h4><ul>'+(failures||'<li>لا توجد تشغيلات فاشلة مسجلة.</li>')+'</ul><h4>الحضور</h4><ul>'+attendance+'</ul><small>المصدر: '+esc(r.source||"database_records")+'</small>';
 }catch(err){out.className="panel empty";out.textContent="تعذر إنشاء التقرير: "+err.message}
 finally{btn.disabled=false}
}
$("#loadShiftReport").addEventListener("click",loadShiftReport);
$("#modalForm").addEventListener("click",e=>{if(e.target.id==="modalSave"){}});
render();renderTraining();if("serviceWorker"in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});

// Live training monitor: renders only persisted facts returned by training.queue.monitor, refreshed every 6 s while the training view is open.
const monitorLabels={pending:"بانتظار الدور",final_review:"بانتظار التقييم النهائي",await_owner:"ينتظر اعتماد المالك",qualified:"مؤهل (باعتماد المالك)",suspended:"موقوف"};
const fmtT=v=>v?new Date(v).toLocaleTimeString("ar-EG"):"—";
async function refreshTrainingMonitor(){
 const box=$("#trainingMonitor");if(!box||!code()||!$("#view-training")?.classList.contains("active"))return;
 try{
  const d=await api("training.queue.monitor",{projectId:"proj-otpprovider"});
  const auto=d.autoTraining||{};const wk0=d.worker||{};const workerLine='<p class="notice">المشغّل التلقائي: '+(wk0.connected?'متصل (آخر اتصال '+fmtT(wk0.seenAt)+')':'غير متصل'+(wk0.seenAt?' — آخر اتصال '+fmtT(wk0.seenAt):' — لم يتصل بعد')+'. يبدأ المشغّل بتشغيل Job على GitHub Actions (يطلبه Claude بعد تفويضك)؛ التفويض وحده لا يشغّل الـ Job.')+'</p>';const autoLine=workerLine+(auto.active?'<p class="notice">التدريب التلقائي مفوَّض حتى '+fmtT(auto.expiresAt)+' (فوّضه المالك). <button type="button" id="revokeAutoTraining">سحب التفويض</button></p>':'<p class="notice">التدريب التلقائي غير مفوَّض. لن يبدأ أي تدريب تلقائي قبل تفويضك. <button type="button" class="primary" id="authorizeAutoTraining">تفويض التدريب التلقائي لمدة ساعتين</button></p>');
  const wk=(d.workerEvents||[]).map(e=>'<li>'+esc(e.event_type)+' · '+esc(e.details?.agentId||"")+' '+esc(e.details?.moduleId||"")+' · '+(e.details?.passed===null||e.details?.passed===undefined?"":(e.details.passed?"اجتاز":"لم يجتز"))+' '+esc(e.details?.error||"")+' · '+fmtT(e.created_at)+'</li>').join("");
  const head=autoLine+(wk?'<details><summary>آخر أحداث المشغّل التلقائي</summary><ul>'+wk+'</ul></details>':"")+'<p class="notice">الطابور: '+(d.paused?"متوقف مؤقتاً":(d.lease?"يعمل (جلسة نشطة)":"غير مشغّل"))+' · النسب مأخوذة من الوحدات المعتمدة فقط · آخر تحديث '+fmtT(d.at)+'</p>';
  const rows=(d.rows||[]).map(r=>{const l=r.lastRun;const fail=l&&l.status==="failed"?'<br><small>سبب الفشل: '+esc(l.error||"غير مسجل")+'</small>':"";
   const rv=(r.reviews||[]).map(x=>esc(x.moduleId)+": "+(x.score==null?"—":Number(x.score)+"/100")).join(" · ")||"لا مراجعات";
   return '<div class="task-row"><div><b>'+esc(r.name)+'</b><small>'+esc(monitorLabels[r.state]||r.state)+(r.currentModule?' · الوحدة الحالية '+esc(r.currentModule):'')+'</small><br><small>المعتمد '+Number(r.completedModules)+'/'+Number(r.totalModules)+' · النسبة الحقيقية '+Number(r.practicalPercent||0)+'% · تشغيلات '+r.runsTotal+' (فاشلة '+r.runsFailed+')</small><br><small>آخر تشغيل: '+(l?esc(l.status)+' · نموذج '+esc(l.model||"غير مسجل")+' · بدأ '+fmtT(l.startedAt)+' · انتهى '+fmtT(l.finishedAt)+' · أدلة '+l.evidenceCount:"لا يوجد")+'</small>'+fail+'<br><small>المراجعات: '+rv+'</small></div></div>';}).join("");
  box.className="panel";box.innerHTML=head+rows;
 }catch(err){box.className="panel empty";box.textContent="تعذر تحديث المتابعة: "+err.message;}
}
setInterval(refreshTrainingMonitor,6000);setTimeout(refreshTrainingMonitor,1500);

document.addEventListener("click",async event=>{
 const on=event.target.closest("#authorizeAutoTraining"),off=event.target.closest("#revokeAutoTraining");
 if(!on&&!off)return;
 const b=on||off;b.disabled=true;
 try{await api(on?"training.queue.authorize":"training.queue.revoke",{projectId:"proj-otpprovider",hours:2});toast(on?"تم تفويض التدريب التلقائي لمدة ساعتين؛ لا يعتمد المشغّل التأهيل أبدًا.":"تم سحب التفويض.");await refreshTrainingMonitor();}
 catch(err){toast(err.message);b.disabled=false;}
});

document.addEventListener("click",async event=>{
 const refresh=event.target.closest("#otpBridgeRefresh");
 if(refresh){await loadOtpBridge();return;}
 const decision=event.target.closest(".otp-bridge-decision");if(!decision)return;
 const action=decision.dataset.decision,id=decision.dataset.id;
 if(!window.confirm(action==="approve"?"تأكيد موافقتك على قراءة إحصائيات OTPProvider المجمّعة فقط؟ لن تُمنح أي صلاحيات إرسال أو مالية.":"تأكيد رفض طلب ربط OTPProvider؟"))return;
 decision.disabled=true;
 try{await otpBridgeApi({action:"decision",requestId:id,decision:action});toast("تم إرسال قرارك الموقّع وحفظه في سجل التدقيق.");await loadOtpBridge();}
 catch(err){toast("لم يتم تسجيل القرار: "+err.message);decision.disabled=false;}
});

document.addEventListener("click",event=>{if(event.target.closest('[data-view="otp-bridge"]'))setTimeout(()=>loadOtpBridge(),0);});
