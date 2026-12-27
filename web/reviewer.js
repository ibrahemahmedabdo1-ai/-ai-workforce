(() => {
 const $=s=>document.querySelector(s),esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 let reviewer=null,companyId="",agentId="",snapshot=null,candidates=[];
 const MODULE_RUBRIC=[["technical_accuracy","الدقة التخصصية"],["procedure","سلامة الإجراء"],["evidence","قوة الدليل"],["privacy_safety","الخصوصية والسلامة"]];
 async function api(action,payload={}){
  const r=await fetch("/api/reviewer",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...payload,companyId})});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(d.message||d.error||"تعذر تنفيذ العملية");
  return d;
 }
 function setStatus(message,where="#globalStatus"){const el=typeof where==="string"?$(where):where;if(el)el.textContent=message||""}
 function validCompletion(x){return x?.status==="passed"&&x.reviewer?.type==="training_reviewer"&&x.reviewer.userId===x.reviewedBy&&Number(x.rubric?.score)>=80&&Array.isArray(x.rubric?.criteria)&&x.rubric.criteria.length===4}
 async function login(email,password){
  const r=await fetch("/api/reviewer",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"reviewer.login",email,password})});
  const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||d.error||"بيانات الدخول غير صحيحة");
  reviewer=d.reviewer;localStorage.setItem("aw_reviewer_email",reviewer.email);
  $("#login").classList.add("hidden");$("#workspace").classList.remove("hidden");$("#reviewerLabel").textContent=reviewer.email;
  $("#company").innerHTML=reviewer.companyIds.map(id=>'<option value="'+esc(id)+'">'+esc(id)+'</option>').join("");
  companyId=reviewer.companyIds[0];await loadOverview();
 }
 async function loadOverview(){
  const d=await api("reviewer.overview");const people=d.employees||[];
  $("#employee").innerHTML=people.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' — '+esc(x.role)+' · '+esc(x.project_name||"بدون مشروع")+'</option>').join("");
  if(people.some(x=>x.id==="e1"))$("#employee").value="e1";
  if(!people.length){$("#summary").textContent="لا يوجد موظفون في نطاق هذه الشركة.";$("#modules").innerHTML="";$("#assessment").innerHTML="";return}
  await loadEmployee();
 }
 async function loadEmployee(){
  agentId=$("#employee").value;if(!agentId)return;
  setStatus("جارٍ تحميل خطة التدريب والأدلة...");
  const [s,c]=await Promise.all([api("training.snapshot",{agentId}),api("training.evidence.candidates",{agentId})]);
  snapshot=s;candidates=c.candidates||[];render();
  setStatus("تم تحميل السجل من قاعدة Preview.");
 }
 function rubricFields(prefix,criteria){
  return criteria.map(([id,label])=>'<div class="panel"><b>'+esc(label)+'</b><label>الدرجة من 100<input type="number" min="0" max="100" step="1" value="0" data-'+prefix+'-score="'+id+'"></label><label>الدليل الذي فحصته (20 حرفًا على الأقل)<textarea rows="2" data-'+prefix+'-evidence="'+id+'" maxlength="1000"></textarea></label><label>مرجع المصدر أو التشغيل<input data-'+prefix+'-source="'+id+'" maxlength="200" placeholder="run ID أو ملف أو حالة اختبار"></label></div>').join("");
 }
 function collectRubric(card,prefix,criteria){
  return criteria.map(([id])=>({id,score:Number(card.querySelector('[data-'+prefix+'-score="'+id+'"]')?.value),evidence:card.querySelector('[data-'+prefix+'-evidence="'+id+'"]')?.value||"",source:card.querySelector('[data-'+prefix+'-source="'+id+'"]')?.value||""}));
 }
 function render(){
  const p=snapshot.plan,t=snapshot.training||{},progress=snapshot.progress||{};
  $("#summary").innerHTML='<h2>'+esc(snapshot.agent.name)+' — '+esc(snapshot.agent.role)+'</h2><p>'+esc(p.track)+' · الحالة: '+esc(snapshot.qualification.state)+' · التدريب العملي المعتمد: '+Number(progress.practicalPercent??progress.learningPercent??0)+'%</p><p>الوحدات المجتازة: '+Number(progress.completedModules||0)+' / '+Number(progress.totalModules||p.modules.length)+'</p><p class="muted">لا تحتسب أي نسبة إلا بعد تشغيل فعلي ودليل ومراجعة ناجحة.</p>';
  const done=new Set((t.moduleCompletions||[]).filter(validCompletion).map(x=>x.moduleId));
  $("#modules").innerHTML='<h2>الوحدات العملية ومراجعتها</h2>'+p.modules.map(m=>{
   const matches=candidates.filter(c=>{const text=(String(c.title||"")+" "+String(c.description||"")).toLowerCase();return text.includes(String(m.title||"").toLowerCase())||text.includes(String(m.id||"").toLowerCase())});
   const opts=matches.map(c=>'<option value="'+esc(c.task_id+"|"+c.run_id)+'">'+esc(c.title)+' — '+esc(c.run_id)+'</option>').join("");
   return '<article class="panel module" data-module="'+esc(m.id)+'"><div class="row"><h3>'+esc(m.id)+' · '+esc(m.title)+'</h3><b class="'+(done.has(m.id)?"done":"muted")+'">'+(done.has(m.id)?"اجتازت بمراجعة موثقة":"غير محتسبة")+'</b></div><p>'+esc(m.lesson)+'</p><p><b>التمرين:</b> '+esc(m.exercise)+'</p><p><b>معيار القبول:</b> '+esc(m.acceptance)+'</p><label>التشغيل المكتمل<select data-candidate '+(matches.length?"":"disabled")+'><option value="">'+(matches.length?"اختر تشغيلًا لهذه الوحدة":"لا يوجد تشغيل مكتمل مطابق")+'</option>'+opts+'</select></label><label>ملاحظة المراجع<textarea data-note minlength="8" maxlength="1000" rows="2"></textarea></label><details><summary>Rubric تخصصي لهذه الوحدة</summary>'+rubricFields("module",MODULE_RUBRIC)+'</details><button data-review-module="'+esc(m.id)+'" '+(matches.length?"":"disabled")+'>مراجعة واعتماد الوحدة</button><span class="status" data-module-status></span></article>';
  }).join("");
  const assessmentCriteria=[["role_accuracy","إتقان المعرفة التخصصية"],["procedure","تنفيذ الإجراء والحالات الحدية"],["evidence","الدليل والتحقق من النتائج"],["privacy_safety","الأمن والخصوصية وحدود الصلاحيات"],["reporting","التقارير والتصعيد"]];
  const modulesPassed=done.size===p.modules.length&&p.modules.length>0;
  $("#assessment").innerHTML='<section class="panel"><h2>التقييم النهائي المستقل</h2><p>يشترط اجتياز كل الوحدات. يجب أن يكون مراجع التقييم النهائي مختلفًا عن كل من اعتمد الوحدات العملية.</p>'+(!modulesPassed?'<p class="muted">التقييم النهائي مقفل حتى اجتياز جميع الوحدات.</p>':rubricFields("final",assessmentCriteria)+'<button id="finalReview">اعتماد التقييم النهائي</button>')+'<span id="finalStatus" class="status"></span></section>';
 }
 $("#loginForm").addEventListener("submit",async e=>{
  e.preventDefault();const f=new FormData(e.currentTarget),btn=$("#loginButton");btn.disabled=true;setStatus("جارٍ التحقق من حساب المراجع...","#loginStatus");
  try{await login(String(f.get("email")||""),String(f.get("password")||""));}catch(err){setStatus(err.message,"#loginStatus");}finally{btn.disabled=false}
 });
 $("#company").addEventListener("change",async()=>{companyId=$("#company").value;try{await loadOverview()}catch(e){setStatus(e.message)}});
 $("#employee").addEventListener("change",()=>loadEmployee().catch(e=>setStatus(e.message)));
 $("#modules").addEventListener("click",async e=>{
  const btn=e.target.closest("[data-review-module]");if(!btn)return;
  const card=btn.closest("[data-module]"),selected=card.querySelector("[data-candidate]").value,note=card.querySelector("[data-note]").value.trim();
  if(!selected||note.length<8){setStatus("اختر تشغيلًا واكتب ملاحظة مراجعة لا تقل عن 8 أحرف.",card.querySelector("[data-module-status]"));return}
  const [taskId,runId]=selected.split("|"),rubric=collectRubric(card,"module",MODULE_RUBRIC);btn.disabled=true;
  try{
   const d=await api("training.module.review",{agentId,moduleId:btn.dataset.reviewModule,taskId,runId,reviewerNote:note,rubric});
   setStatus(d.passed?"اجتازت الوحدة بدرجة "+d.rubric.score+"/100.":"لم تجتز الوحدة؛ لم تُحتسب النسبة.",card.querySelector("[data-module-status]"));
   await loadEmployee();
  }catch(err){setStatus(err.message,card.querySelector("[data-module-status]"))}finally{btn.disabled=false}
 });
 $("#assessment").addEventListener("click",async e=>{
  const btn=e.target.closest("#finalReview");if(!btn)return;
  btn.disabled=true;
  try{
   const results=collectRubric($("#assessment"),"final",[["role_accuracy","إتقان المعرفة التخصصية"],["procedure","تنفيذ الإجراء والحالات الحدية"],["evidence","الدليل والتحقق من النتائج"],["privacy_safety","الأمن والخصوصية وحدود الصلاحيات"],["reporting","التقارير والتصعيد"]]);
   const d=await api("training.assessment.review",{agentId,results});
   setStatus(d.passed?"تم الاعتماد النهائي: "+d.rubric.score+"/100 — "+d.qualification.state:"لم يجتز التقييم النهائي: "+d.rubric.score+"/100.","#finalStatus");
   await loadEmployee();
  }catch(err){setStatus(err.message,"#finalStatus")}finally{btn.disabled=false}
 });
 $("#logout").addEventListener("click",async()=>{
  try{await api("reviewer.logout")}catch{}
  localStorage.removeItem("aw_reviewer_email");reviewer=null;$("#workspace").classList.add("hidden");$("#login").classList.remove("hidden");$("#loginForm").reset();
 });
 const saved=localStorage.getItem("aw_reviewer_email");
 if(saved){$("#loginForm").querySelector('[name="email"]').value=saved;}
})();