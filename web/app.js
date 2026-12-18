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
document.addEventListener("click",async e=>{const btn=e.target.closest("#switchTrainingReviewer");if(!btn)return;btn.disabled=true;try{await reviewerApi("reviewer.logout",{})}catch{}localStorage.removeItem("aw_reviewer_email");localStorage.removeItem("aw_access_code");location.reload();});
const saveLocal=()=>{};
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function toast(t){const el=$("#toast");el.textContent=t;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2400)}
function avatarUrl(person){return window.AWAvatar.url(person)}
async function hydrateEmployeePhotos(){const companyId=localStorage.getItem('aw_company_id')||'code-empire';const imgs=[...document.querySelectorAll('[data-photo-agent]')],ids=[...new Set(imgs.map(x=>x.dataset.photoAgent).filter(Boolean))];await Promise.all(ids.map(async id=>{const key=companyId+':'+id;if(!state.photoCache.has(key)){const pending=fetch('/api/image',{method:'POST',headers:{'Content-Type':'application/json','X-Workforce-Access-Code':code()},body:JSON.stringify({action:'employee.photo',agentId:id,companyId})}).then(async r=>{const d=await r.json();return r.ok?d.photoUrl:null}).catch(()=>null);state.photoCache.set(key,pending)}const photo=await state.photoCache.get(key);if(photo)document.querySelectorAll('[data-photo-agent="'+CSS.escape(id)+'"]').forEach(img=>{img.src=photo})}))}
function employeeInlineAvatar(id,name){const person=state.employees.find(e=>e.id===id)||{id,name};return '<img class="employee-inline-photo" data-photo-agent="'+esc(id||"") +'" src="'+esc(avatarUrl(person))+'" alt="" loading="lazy">'}
function employeeCard(e){return '<article class="employee-card"><div class="employee-avatar"><img data-photo-agent="'+(esc(e.id))+'" src="'+esc(avatarUrl(e))+'" alt="صورة رمزية لـ '+esc(e.name)+'" loading="lazy"></div><div class="meta"><b>'+esc(e.name)+'</b><small>'+esc(e.role)+' • '+esc(e.dept||"")+(e.project_name?' • '+esc(e.project_name):'')+'</small></div><span class="tag">'+(e.personal?"شخصي":esc(e.status||"نشط"))+'</span></article>'}
function taskRow(t){const status=t.status||"queued",employeeName=state.employees.find(e=>e.id===t.agent_id)?.name||"غير محدد";return '<div class="task-row"><div><b>'+esc(t.title)+'</b><small><span class="employee-name-with-photo">'+employeeInlineAvatar(t.agent_id,employeeName)+'<span>'+esc(employeeName)+'</span></span> • '+esc(priorities[t.priority]||t.priority||"عادية")+' • '+esc(t.created_at?new Date(t.created_at).toLocaleString("ar-EG"):"")+'</small></div><div style="display:flex;gap:8px;align-items:center"><select class="task-status" data-id="'+esc(t.id)+'">'+[...new Set([status,...(TASK_NEXT[status]||[])])].map(v=>'<option value="'+v+'" '+(status===v?"selected":"")+'>'+labels[v]+'</option>').join("")+'</select>'+(status==="queued"?'<button class="secondary task-run" data-id="'+esc(t.id)+'">تشغيل تحليلي</button>':"")+'</div></div>'}
function render(){
 const count=state.employees.filter(e=>!e.personal).length,open=state.tasks.filter(t=>!["completed","cancelled"].includes(t.status)).length;
 $("#employeeCount").textContent=count;$("#statEmployees").textContent=count;$("#statTasks").textContent=open;$("#statApprovals").textContent=state.approvals.filter(a=>a.status==="pending").length;$("#approvalCount").textContent=state.approvals.filter(a=>a.status==="pending").length;$("#statKnowledge").textContent=state.files.length;$("#reportEmployees").textContent=count;$("#reportTasks").textContent=state.tasks.length;$("#reportDone").textContent=state.tasks.filter(t=>t.status==="completed").length;$("#reportFiles").textContent=state.files.length;const reportAgent=$("#shiftReportAgent");if(reportAgent){const previous=reportAgent.value;reportAgent.innerHTML=state.employees.filter(e=>!e.personal).map(e=>'<option value="'+esc(e.id)+'">'+esc(e.name)+' — '+esc(e.role)+'</option>').join("");if(state.employees.some(e=>e.id===previous))reportAgent.value=previous;}
 $("#featuredEmployees").innerHTML=state.employees.length?state.employees.slice(0,6).map(employeeCard).join(""):'<div class="panel empty">جارٍ تحميل الموظفين من قاعدة البيانات.</div>';
 const q=($("#employeeSearch")?.value||"").toLowerCase(),f=$("#employeeFilter")?.value||"all";
 $("#employeeList").innerHTML=state.employees.filter(e=>(f==="all"||e.dept===f)&&[e.name,e.role,e.dept].join(" ").toLowerCase().includes(q)).map(employeeCard).join("")||'<div class="panel empty">لا توجد بيانات موظفين محملة حالياً.</div>';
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
function navigate(view){document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id==="view-"+view));document.querySelectorAll(".nav").forEach(v=>v.classList.toggle("active",v.dataset.view===view));const titles={overview:"نظرة عامة",companies:"الشركات والمشروعات",office:"المكتب",employees:"الموظفون",tasks:"المهام",training:"تدريب الموظفين",knowledge:"ملفات المعرفة",approvals:"الموافقات",reports:"التقارير",shifts:"جداول الورديات",agents:"تشغيل الموظفين"};$("#pageTitle").textContent=titles[view]||"مركز القيادة";render();if(view==="training")renderTraining();if(view==="companies")renderOrg()}
document.addEventListener("click",async e=>{const n=e.target.closest("[data-view]");if(n){navigate(n.dataset.view);return}const g=e.target.closest("[data-go]");if(g){navigate(g.dataset.go);return}const decision=e.target.closest(".approval-decision");if(decision){decision.disabled=true;try{await api("approval.decide",{id:decision.dataset.id,status:decision.dataset.status});await window.workforceRefresh();toast("تم تسجيل قرار الموافقة؛ لم يُنفذ أي إجراء خارجي")}catch(err){toast(err.message);decision.disabled=false}}});
function openModal(title,html,onSave){$("#modalTitle").textContent=title;$("#modalBody").innerHTML=html;$("#modal").showModal();$("#modalForm").onsubmit=async e=>{e.preventDefault();const btn=$("#modalSave");btn.disabled=true;try{const result=await onSave();if(result!==false){$("#modal").close();render()}}catch(err){toast(err.message)}finally{btn.disabled=false}}}
function addTask(){const requestId=crypto.randomUUID();openModal("إنشاء مهمة للفريق",'<div class="field"><label>عنوان المهمة</label><input name="title" maxlength="240" required></div><div class="field"><label>المشروع</label><select name="projectId">'+state.projects.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join("")+'</select></div><div class="field"><label>التفاصيل</label><textarea name="description" maxlength="4000"></textarea></div><div class="field"><label>الموظف المسؤول</label><select name="agentId">'+state.employees.filter(e=>!e.personal).map(e=>'<option value="'+esc(e.id)+'">'+esc(e.name)+' — '+esc(e.role)+'</option>').join("")+'</select></div><div class="field"><label>الأولوية</label><select name="priority"><option value="normal">عادية</option><option value="high">عالية</option><option value="urgent">عاجلة</option></select></div><div class="field"><label><input type="checkbox" name="practice"> هذه مهمة تدريبية/محاكاة وليست مهمة تشغيلية</label></div><div class="notice">ستُحفظ المهمة تحت المشروع المختار. التشغيل ينتج تحليلاً ومسودة فقط؛ والتمرين التدريبي يُسجل بعلامة مستقلة ولا يفتح صلاحيات تشغيلية.</div>',async()=>{const f=new FormData($("#modalForm"));const d=await api("task.create",{requestId,title:f.get("title"),description:f.get("description"),agentId:f.get("agentId"),projectId:f.get("projectId"),priority:f.get("priority"),practice:f.get("practice")==="on"});await window.workforceRefresh();toast("تم حفظ المهمة في قاعدة بيانات المشروع");return d})}
function addCompany(){openModal("إضافة شركة",'<div class="field"><label>اسم الشركة</label><input name="name" maxlength="120" required></div><div class="field"><label>الشركة الأم</label><select name="parentCompanyId">'+state.companies.map(c=>'<option value="'+esc(c.id)+'" '+(c.id==="code-empire"?"selected":"")+'>'+esc(c.name)+'</option>').join("")+'</select></div>',async()=>{const f=new FormData($("#modalForm"));const d=await api("company.create",{name:f.get("name"),parentCompanyId:f.get("parentCompanyId")});localStorage.setItem("aw_company_id",d.company.id);await window.workforceRefresh();toast("تم إنشاء الشركة وربط عضويتك بها");return d})}
function addProject(){if(!state.companies.length){toast("حمّل الشركات أولاً.");return}openModal("إضافة مشروع",'<div class="field"><label>اسم المشروع</label><input name="name" maxlength="120" required></div><div class="field"><label>الشركة المالكة</label><select name="targetCompanyId">'+state.companies.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join("")+'</select></div><div class="field"><label>الوصف</label><textarea name="description" maxlength="2000"></textarea></div>',async()=>{const f=new FormData($("#modalForm"));const d=await api("project.create",{name:f.get("name"),targetCompanyId:f.get("targetCompanyId"),description:f.get("description")});await window.workforceRefresh();toast("تم إنشاء المشروع");return d})}
function addEmployee(){if(!state.projects.length){toast("أنشئ مشروعاً أولاً ثم أضف الموظف.");return}openModal("إضافة موظف ذكاء اصطناعي",'<div class="field"><label>الاسم</label><input name="name" maxlength="100" required></div><div class="field"><label>الدور الوظيفي</label><input name="role" maxlength="120" required></div><div class="field"><label>القسم</label><input name="department" maxlength="100" required></div><div class="field"><label>المشروع</label><select name="projectId">'+state.projects.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' — '+esc(p.company_name||"")+'</option>').join("")+'</select></div><div class="field"><label>تعليمات الموظف</label><textarea name="instructions" maxlength="12000" required></textarea></div><div class="field"><label>الجنسية (اختياري)</label><input name="nationality"></div><div class="field"><label>النموذج حسب الدور والتكلفة</label><select name="modelId"><option value="gemini-3.5-flash-lite">Flash-Lite — سريع واقتصادي</option><option value="gemini-3.5-flash">Flash — متوازن</option><option value="gemini-3.8-flash">Flash 3.8 — تحليل أعمق</option></select></div><div class="notice">سيُنشأ الموظف بحالة «مهيأ»، ولا يبدأ التشغيل حتى تفعيله ومراجعة تعليماته.</div>',async()=>{const f=new FormData($("#modalForm"));const d=await api("agent.create",{name:f.get("name"),role:f.get("role"),department:f.get("department"),projectId:f.get("projectId"),instructions:f.get("instructions"),nationality:f.get("nationality"),modelId:f.get("modelId")});await window.workforceRefresh();toast("تم إنشاء الموظف بحالة مهيأ");return d})}
let trainingLoadToken=0;
async function loadTrainingDetails(){
 const agentId=$("#trainingAgent")?.value;if(!agentId)return;
 const token=++trainingLoadToken;
 $("#trainingPlan").innerHTML='<div class="empty">جارٍ تحميل خطة التدريب...</div>';
 $("#trainingAssessment").innerHTML="";
 try{
  const d=await api("training.snapshot",{agentId});if(token!==trainingLoadToken)return;
  const p=d.plan,t=d.training;
  $("#trainingPlan").innerHTML='<h3>'+esc(p.track)+'</h3><p>'+esc(p.mission)+'</p><b>الأهداف</b><ul>'+p.learningObjectives.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><b>التمارين العملية</b><ol>'+p.practicalExercises.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ol><b>حدود الصلاحيات</b><ul>'+p.boundaries.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><p class="notice">قاعدة التأهيل: '+esc(p.qualificationRule)+'</p>';
  const old=new Map((t?.assessmentResults||[]).map(x=>[x.id,x]));
   $("#trainingAssessment").innerHTML='<h3>التقييم النهائي — Rubric من 100 نقطة</h3><p class="notice">حفظ المسودة لا يمنح التأهيل. الاعتماد يتطلب جلسة مراجع مستقلة ومصدرًا موثقًا لكل معيار.</p>'+p.assessment.map(c=>{const r=old.get(c.id)||{};return '<article class="panel"><b>'+esc(c.label)+' · وزن '+c.weight+'%</b><div class="field"><label>الدرجة (0–100)</label><input type="number" min="0" max="100" data-training-score="'+esc(c.id)+'" value="'+(Number(r.score)||0)+'"></div><div class="field"><label>الدليل الذي فحصه المراجع (20 حرفًا على الأقل)</label><textarea rows="2" maxlength="1000" data-training-evidence="'+esc(c.id)+'">'+esc(r.evidence||"")+'</textarea></div><div class="field"><label>مرجع المصدر/الاختبار</label><input data-training-source="'+esc(c.id)+'" maxlength="200" value="'+esc(r.source||"")+'" placeholder="معرّف تشغيل أو ملف أو حالة اختبار"></div></article>'}).join("")+'<div class="filters"><button class="secondary" id="saveTrainingAssessment">حفظ مسودة تقييم فقط</button><button class="primary" id="approveTrainingAssessment">اعتماد التقييم بواسطة مراجع مستقل</button><button class="secondary" id="switchTrainingReviewer" type="button">تبديل حساب المراجع / تسجيل الخروج</button><button class="primary" id="runAiFinalAssessment" type="button">تشغيل مراجع التقييم النهائي AI</button><button class="secondary" id="ownerApproveAiQualification" type="button">اعتماد التأهيل بصفتي المالك</button></div><span id="aiFinalReviewStatus" class="agent-status"></span><span id="trainingAssessmentStatus" class="agent-status"></span>';
  const candidateData=await api("training.evidence.candidates",{agentId});
  const candidates=candidateData.candidates||[];
   const completedModules=new Set((t?.moduleCompletions||[]).filter(x=>x.status==="passed"&&((x.reviewer?.type==="training_reviewer"&&x.reviewer.userId===x.reviewedBy)||(x.reviewer?.type==="ai_training_reviewer"&&x.reviewer.agentId===x.reviewedBy))&&x.rubric?.score>=80&&Array.isArray(x.rubric?.criteria)&&x.rubric.criteria.length===4).map(x=>x.moduleId));
  $("#trainingPlan").insertAdjacentHTML("beforeend",'<h3>التنفيذ العملي للوحدات</h3><p class="notice">إنشاء المهمة أو قراءة المنهج لا يرفع النسبة. يلزم تشغيل المهمة، مراجعة مخرجها واعتماد إكمالها، ثم حفظ الدليل هنا.</p><div id="trainingModules"></div>');
  $("#trainingModules").innerHTML=(p.modules||[]).map(m=>{
   const done=completedModules.has(m.id);
   const matching=candidates.filter(c=>{const context=(String(c.title||"")+" "+String(c.description||"")).toLocaleLowerCase();return context.includes(String(m.title||"").toLocaleLowerCase())||context.includes(String(m.id||"").toLocaleLowerCase())});
   const options=matching.map(c=>'<option value="'+esc(c.task_id+'|'+c.run_id)+'">'+esc(c.title)+' — تشغيل '+esc(c.run_id)+'</option>').join("");
    const rubricIds=["technical_accuracy","procedure","evidence","privacy_safety"];const rubricUi=rubricIds.map(id=>'<div class="panel"><b>'+({technical_accuracy:"الدقة التخصصية",procedure:"سلامة الإجراء",evidence:"قوة الدليل",privacy_safety:"الخصوصية والسلامة"}[id])+'</b><label>الدرجة <input type="number" min="0" max="100" value="0" data-module-score="'+id+'"></label><textarea rows="2" data-module-evidence="'+id+'" placeholder="ماذا فحصت؟ وما النتيجة؟"></textarea><input data-module-source="'+id+'" placeholder="مرجع المصدر/التشغيل"></div>').join("");return '<article class="panel training-module" data-module-id="'+esc(m.id)+'"><b>'+esc(m.id)+' · '+esc(m.title)+'</b><span class="pill">'+(done?"مكتملة بدليل":"لم تُحتسب بعد")+'</span><p>'+esc(m.lesson)+'</p><p><b>تمرين:</b> '+esc(m.exercise)+'</p><p><b>معيار القبول:</b> '+esc(m.acceptance)+'</p><div class="field"><label>تشغيل مكتمل لهذه الوحدة</label><select class="training-candidate" '+(matching.length?"":"disabled")+'><option value="">'+(matching.length?"اختر المهمة والتشغيل":"لا يوجد تشغيل مكتمل مطابق بعد")+'</option>'+options+'</select></div><div class="field"><label>ملاحظة المراجع</label><textarea class="training-review-note" rows="2" minlength="8" maxlength="1000" placeholder="ملخص المراجعة البشرية"></textarea></div><details><summary>Rubric مراجعة الوحدة (4 معايير)</summary>'+rubricUi+'</details><div class="filters"><button class="secondary training-module-create" data-module="'+esc(m.id)+'">إنشاء مهمة تدريبية</button><button class="primary training-module-complete" data-module="'+esc(m.id)+'" '+(matching.length?"":"disabled")+'>'+(done?"إعادة مراجعة دليل الوحدة":"اعتماد إكمال الوحدة")+'</button><button class="secondary training-module-ai-review" data-module="'+esc(m.id)+'" '+(matching.length?"":"disabled")+' >مراجعة الوحدة بواسطة AI</button></div></article>';
  }).join("");
  if(t?.evaluation){$("#trainingAssessmentStatus").textContent='آخر تقييم: '+t.evaluation.score+'/100 — '+(t.evaluation.qualified?'مؤهل للمحاكاة':t.evaluation.status==='incomplete'?'غير مكتمل':'يحتاج إعادة تدريب')+' · '+(t.reviewedAt||t.reviewedAt||"");}
  $("#trainingStatus").textContent="تم تحميل خطة "+p.track+" للموظف "+d.agent.name+" — الحالة الحالية: "+d.agent.status;
 }catch(err){if(token===trainingLoadToken){$("#trainingPlan").textContent=err.message;$("#trainingAssessment").textContent="تعذر تحميل التقييم."}}
}
function renderTraining(){
 const select=$("#trainingAgent");if(!select)return;
 const people=state.employees.filter(e=>!e.personal),old=select.value;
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
  const d=await api("training.snapshot",{agentId});
  const module=d.plan.modules.find(x=>x.id===moduleId);if(!module){toast("الوحدة التدريبية غير موجودة");return}
  create.disabled=true;
  try{
   await api("task.create",{requestId:crypto.randomUUID(),agentId,title:"تدريب "+module.id+" — "+module.title,description:module.exercise+"\n\nمعيار القبول: "+module.acceptance,priority:"normal",practice:true});
   await window.workforceRefresh();toast("أُنشئت مهمة تدريبية فقط؛ لم تُحتسب الوحدة بعد.");
  }catch(err){toast(err.message);create.disabled=false}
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
 const runFinal=e.target.closest("#runAiFinalAssessment"),approve=e.target.closest("#ownerApproveAiQualification");
 if(!runFinal&&!approve)return;
 const btn=runFinal||approve,agentId=$("#trainingAgent").value;btn.disabled=true;
 try{
  if(runFinal){
   const d=await aiReviewerApi("training.assessment.review",{agentId});
   $("#aiFinalReviewStatus").textContent=d.passed?"اجتاز مراجع التقييم النهائي AI بدرجة "+d.rubric.score+"/100 — ينتظر اعتمادك البشري.":"لم يجتز التقييم النهائي: "+d.rubric.score+"/100 — لا يمنح التأهيل.";
  }else{
   const d=await aiReviewerApi("training.owner.approve",{agentId});
   $("#aiFinalReviewStatus").textContent="تم اعتماد المالك. حالة التأهيل: "+d.qualification.state;
  }
  await loadTrainingDetails();await window.workforceRefresh();
 }catch(err){$("#aiFinalReviewStatus").textContent=err.message;toast(err.message)}
 finally{btn.disabled=false}
});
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
$("#taskList").addEventListener("click",async e=>{
 const btn=e.target.closest(".task-run");if(!btn)return;
 btn.disabled=true;try{const d=await api("task.run",{id:btn.dataset.id});toast(d.execution==="analysis_only"?"اكتمل التحليل وأصبحت المهمة بانتظار المراجعة":"تم تشغيل المهمة");await window.workforceRefresh()}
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
