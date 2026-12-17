(() => {
  const roles = [
    ["e0","عمر","مدير التشغيل"],["e1","ليلى","دعم عربي أول"],["e2","كريم","دعم عربي ثانٍ"],["e3","Emma","دعم إنجليزي"],["e4","نور","متابعة التذاكر"],["e5","أحمد","تشغيل OTP"],["e6","مريم","WhatsApp والموردون"],["e7","يوسف","فشل التسليم"],["e8","سلمى","المدفوعات"],["e9","محمود","المحافظ والفواتير"],["e10","جنى","متابعة العملاء"],["e11","زياد","مراقبة النظام"],["e12","خالد","الأمن والاحتيال"],["e13","دينا","الجودة والاختبارات"],["e14","مصطفى","المراجعة المالية"],["e15","ملك","التسويق والمبيعات"],["e16","سارة","السكرتيرة الشخصية"]
  ];
  const teamRoles = roles.filter(r => r[0] !== "e16");
  const $ = (s) => document.querySelector(s);
  const state = { employee:"e0", busy:false, accessCode:localStorage.getItem("aw_access_code") || "", history:[], pendingTaskRequest:null, photoCache:new Map(), agents:teamRoles.map(r=>({id:r[0],name:r[1],role:r[2],department:"",profile_json:{},status:"active"})) };
  const selectedCompany=()=>localStorage.getItem("aw_company_id")||"otpprovider";
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const nav = document.querySelector('[data-view="reports"]');
  if (!nav || document.getElementById("view-agents")) return;
  nav.insertAdjacentHTML("afterend", '<button class="nav" data-view="agents">✦ <span>تشغيل الموظفين</span></button>');
  const main = document.querySelector("main.main");
  main.insertAdjacentHTML("beforeend", `
    <section id="view-agents" class="view">
      <div class="toolbar"><div><h2>تشغيل الموظفين</h2><p>إرسال مهمة إلى موظف ذكاء اصطناعي والحصول على تحليل موثق. لا توجد إجراءات خارجية تلقائية.</p></div><button class="secondary" id="agentHealth">اختبار الاتصال</button></div>
      <div class="agent-settings panel"><input id="agentAccessCode" type="password" autocomplete="off" placeholder="رمز الوصول الخاص"><button class="secondary" id="saveAccessCode">حفظ الرمز</button><span class="agent-status" id="agentStatus">الخادم يعمل على Vercel.</span></div>
      <div class="agent-layout">
        <aside class="agent-panel"><h3>اختر الموظف</h3><div class="agent-list" id="agentChoices"></div></aside>
        <section class="agent-chat"><div><b id="agentSelected">عمر — مدير التشغيل</b><div class="agent-result-meta">وضع التحليل فقط • يتطلب إعداد مفتاح مجاني على الخادم</div></div><div class="agent-messages" id="agentMessages"><div class="agent-message assistant">أهلاً بك. اختر موظفاً واكتب له المهمة. لن أزعم تنفيذ أي إجراء خارجي.</div></div><form class="agent-form" id="agentForm"><textarea id="agentTask" maxlength="6000" placeholder="اكتب المهمة أو السؤال..."></textarea><button class="primary" id="agentSend" type="submit">إرسال المهمة للموظف</button></form></section>
      </div>
      <div class="notice">البيانات الحساسة ومفاتيح API وكلمات المرور ممنوع إدخالها. سارة الشخصية لها مساحة مستقلة. مهام فريق الشركة تُحفظ في قاعدة البيانات وتُشغّل عند الطلب؛ لا توجد إجراءات خارجية تلقائية أو اتصال مباشر بأنظمة الإنتاج.</div>
    </section>`);
  const choices = $("#agentChoices");
  async function hydrateChoicePhotos() {
    const companyId=selectedCompany();
    const imgs=[...choices.querySelectorAll("[data-photo-agent]")];
    await Promise.all(imgs.map(async img=>{
      const id=img.dataset.photoAgent, key=companyId+":"+id;
      if(!state.photoCache.has(key)){
        const pending=fetch(endpoint("/api/image"),{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":state.accessCode},body:JSON.stringify({action:"employee.photo",agentId:id,companyId})})
          .then(async r=>{const d=await r.json();return r.ok?d.photoUrl:null}).catch(()=>null);
        state.photoCache.set(key,pending);
      }
      const photo=await state.photoCache.get(key);
      if(photo&&img.isConnected)img.src=photo;
    }));
  }
  function renderChoices(agents) {
    const rows=(agents||[]).filter(a=>a&&a.id&&a.name&&a.role);
    if(rows.length) state.agents=rows;
    if(!state.agents.some(a=>String(a.id)===String(state.employee))) state.employee=state.agents[0]?.id||"";
    choices.innerHTML=state.agents.map(a=>'<button class="agent-choice '+(String(a.id)===String(state.employee)?'active':'')+'" data-employee="'+esc(a.id)+'"><img data-photo-agent="'+esc(a.id)+'" src="'+AWAvatar.url(a)+'" alt="صورة '+esc(a.name)+'" loading="lazy"><span><b>'+esc(a.name)+'</b><small>'+esc(a.role)+' · '+esc(a.department||"")+(a.status&&a.status!=="active"?" · "+esc(a.status):"")+'</small></span></button>').join("");
    hydrateChoicePhotos();
    const selected=state.agents.find(a=>String(a.id)===String(state.employee));
    if(selected) $("#agentSelected").textContent=selected.name+" — "+selected.role;
  }
  renderChoices(state.agents);

  $("#agentAccessCode").value = state.accessCode;
  async function loadCompanies() {
    if(!state.accessCode)return [];
    const r=await fetch(endpoint("/api/workforce"),{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":state.accessCode},body:JSON.stringify({action:"companies.list"})});
    const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"تعذر تحميل الشركات");
    const select=$("#workforceCompany");
    if(select){
      const companies=d.companies||[];
      select.innerHTML=companies.map((c,i)=>'<option value="'+esc(c.id)+'">'+(c.id==='code-empire'?'المجموعة الأم':c.id==='otpprovider'?'الشركة الرئيسية':'شركة مستقلة')+' • '+esc(c.name)+' — '+c.agent_count+' موظف / '+c.task_count+' مهمة</option>').join("");
      let active=selectedCompany();
      if(!localStorage.getItem("aw_company_selection_initialized")){const primary=companies.find(c=>c.id==="otpprovider");if(primary&&Number(primary.task_count)>0&&!Number(companies.find(c=>c.id===active)?.task_count))active=primary.id;localStorage.setItem("aw_company_selection_initialized","1");}
      if(!companies.some(c=>c.id===active))active=companies.some(c=>c.id==="otpprovider")?"otpprovider":(companies[0]?.id||"");
      if(active){localStorage.setItem("aw_company_id",active);select.value=active;}
    }
    return d.companies||[];
  }
  async function loadTeam() {
    if (!state.accessCode) return null;
    const url=endpoint("/api/workforce");
    await loadCompanies();
    const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":state.accessCode},body:JSON.stringify({action:"bootstrap",companyId:selectedCompany()})});
    const d=await r.json();
    if(!r.ok) throw new Error(d.message||d.error||"تعذر تحميل بيانات الفريق");
    if(window.workforceApplyBootstrap) window.workforceApplyBootstrap(d);
    renderChoices(d.agents||[]);
    $("#agentStatus").textContent="قاعدة بيانات الفريق متصلة • "+(d.agents||[]).length+" موظفاً";
    return d;
  }
  window.agentLoadTeam=loadTeam;
  const topActions=document.querySelector(".top-actions");
  if(topActions&&!document.getElementById("workforceCompany"))topActions.insertAdjacentHTML("afterbegin",'<label class="company-switch-label">الشركة <select id="workforceCompany" aria-label="الشركة النشطة"></select></label>');
  const companySelect=$("#workforceCompany");
  if(companySelect)companySelect.addEventListener("change",()=>{localStorage.setItem("aw_company_id",companySelect.value);loadTeam().catch(e=>$("#agentStatus").textContent=e.message);});
  window.addEventListener("storage",e=>{if(e.key==="aw_company_id"&&state.accessCode){if(companySelect)companySelect.value=e.newValue||"otpprovider";loadTeam().catch(err=>$("#agentStatus").textContent=err.message);}});
  window.addEventListener("pageshow",()=>{if(state.accessCode)loadTeam().catch(err=>$("#agentStatus").textContent=err.message);});
  function addMessage(text, who, meta="") {
    const el = document.createElement("div");
    el.className = "agent-message " + who;
    el.textContent = text + (meta ? "\n\n"+meta : "");
    $("#agentMessages").appendChild(el);
    $("#agentMessages").scrollTop = $("#agentMessages").scrollHeight;
  }
  function endpoint(path) { return location.origin + path; }
    choices.addEventListener("click", e => {
    const b=e.target.closest("[data-employee]"); if(!b)return;
    state.employee=b.dataset.employee;
    choices.querySelectorAll(".agent-choice").forEach(x=>x.classList.toggle("active",x===b));
    const r=state.agents.find(x=>String(x.id)===String(state.employee)); if(!r)return;
    $("#agentSelected").textContent=r.name+" — "+r.role;
    $("#agentMessages").innerHTML="";
    addMessage("أنا "+r.name+". اكتب المهمة وسأحللها وفق دوري. لا أمتلك وصولاً تلقائياً إلى أنظمة الشركة.","assistant");
  });
  $("#saveAccessCode").onclick=()=>{state.accessCode=$("#agentAccessCode").value.trim();localStorage.setItem("aw_access_code",state.accessCode);$("#agentStatus").textContent="تم حفظ الرمز؛ جارٍ اختبار قاعدة بيانات الفريق...";loadTeam().catch(e=>$("#agentStatus").textContent=e.message);};
  $("#agentHealth").onclick=async()=>{
    const url=endpoint("/api/health");
    if(!url){$("#agentStatus").textContent="تعذر تحديد عنوان Vercel الحالي.";return;}
    $("#agentStatus").textContent="جارٍ الفحص...";
    try{const r=await fetch(url);const d=await r.json();$("#agentStatus").textContent=d.ok?(d.mode==="ai-ready"?"الخادم متصل ومفتاح النموذج مضبوط.":"الخادم متصل، لكن مفتاح الذكاء الاصطناعي غير مضبوط."):"تعذر الفحص.";await loadTeam();}catch(e){$("#agentStatus").textContent="تعذر الوصول للخادم. تحقق من الرابط والإنترنت.";}
  };
  $("#agentForm").onsubmit=async e=>{
    e.preventDefault(); if(state.busy)return;
    const task=$("#agentTask").value.trim();if(!task)return;
    const url=endpoint("/api/workforce");
    addMessage(task,"user");$("#agentTask").value="";
    if(!url){addMessage("أدخل رابط الخادم المنشور أولاً.","assistant");return;}
    if(!state.accessCode){addMessage("أدخل رمز الوصول واحفظه أولاً.","assistant");return;}
    const scope=[selectedCompany(),state.employee,task].join("\u0000");
    if(!state.pendingTaskRequest||state.pendingTaskRequest.scope!==scope) state.pendingTaskRequest={scope,id:crypto.randomUUID()};
    const requestId=state.pendingTaskRequest.id;
    state.busy=true;$("#agentSend").disabled=true;$("#agentSend").textContent="جارٍ تسجيل المهمة...";
    try{
      const headers={"Content-Type":"application/json","X-Workforce-Access-Code":state.accessCode};
      const created=await fetch(url,{method:"POST",headers,body:JSON.stringify({action:"task.create",requestId,companyId:selectedCompany(),agentId:state.employee,title:task.slice(0,240),description:task,priority:"normal"})});
      const td=await created.json();if(!created.ok)throw new Error(td.message||td.error||"تعذر تسجيل المهمة.");
      $("#agentSend").textContent="جارٍ تشغيل الموظف...";
      const run=await fetch(url,{method:"POST",headers,body:JSON.stringify({action:"task.run",companyId:selectedCompany(),id:td.task.id})});
      const d=await run.json();if(!run.ok)throw new Error(d.message||d.error||"تم تسجيل المهمة لكن تعذر تشغيلها.");
      state.pendingTaskRequest=null;
      addMessage(d.answer,"assistant","المهمة: "+d.taskId+" • التشغيل: "+d.runId+" • النموذج: "+d.model+" • النتيجة مسودة تحليلية فقط، ولم ينفذ إجراء خارجي.");
      await loadTeam().catch(err=>addMessage("تم تشغيل المهمة، لكن تعذر تحديث بيانات الفريق: "+err.message,"assistant"));
    }catch(err){addMessage("لم تكتمل المهمة: "+err.message,"assistant");}
    finally{state.busy=false;$("#agentSend").disabled=false;$("#agentSend").textContent="إرسال المهمة للموظف";}
  };
  if(state.accessCode) loadTeam().catch(e=>$("#agentStatus").textContent="تعذر تحميل بيانات الفريق: "+e.message);
})();
