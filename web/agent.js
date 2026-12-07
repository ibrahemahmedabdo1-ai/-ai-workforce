(() => {
  const roles = [
    ["e0","عمر","مدير التشغيل"],["e1","ليلى","دعم عربي أول"],["e2","كريم","دعم عربي ثانٍ"],["e3","Emma","دعم إنجليزي"],["e4","نور","متابعة التذاكر"],["e5","أحمد","تشغيل OTP"],["e6","مريم","WhatsApp والموردون"],["e7","يوسف","فشل التسليم"],["e8","سارة المالية","المدفوعات"],["e9","محمود","المحافظ والفواتير"],["e10","جنى","متابعة العملاء"],["e11","زياد","مراقبة النظام"],["e12","خالد","الأمن والاحتيال"],["e13","دينا","الجودة والاختبارات"],["e14","مصطفى","المراجعة المالية"],["e15","ملك","التسويق والمبيعات"],["e16","سارة","السكرتيرة الشخصية"]
  ];
  let teamRoles = roles.filter(r => r[0] !== "e16");
  const $ = (s) => document.querySelector(s);
  const state = { employee:"", companyId:"", busy:false, endpoint:"", history:[], meetings:[] };
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const nav = document.querySelector('[data-view="reports"]');
  if (!nav || document.getElementById("view-agents")) return;
  nav.insertAdjacentHTML("afterend", '<button class="nav" data-view="agents">✦ <span>تشغيل الموظفين</span></button>');
  const main = document.querySelector("main.main");
  main.insertAdjacentHTML("beforeend", `
    <section id="view-agents" class="view">
      <div class="toolbar"><div><h2>تشغيل الموظفين</h2><p>محادثة مباشرة مع كل موظف، وتكليفه بمهام محفوظة، وعقد اجتماعات للفريق.</p></div><button class="secondary" id="createMeeting">＋ عقد اجتماع</button><button class="secondary" id="agentHealth">اختبار الاتصال</button></div>
      <div class="agent-settings panel"><input id="agentEndpoint" placeholder="رابط الخادم"><button class="secondary" id="saveEndpoint">حفظ الرابط</button><span class="agent-status" id="agentStatus">لم يتم فحص الاتصال بعد.</span></div>
      <section class="panel" id="teamMeetings"><h3>اجتماعات الفريق</h3><div id="meetingList">لا توجد اجتماعات محملة.</div></section><div class="agent-layout">
        <aside class="agent-panel"><h3>اختر الموظف</h3><div class="agent-list" id="agentChoices"></div></aside>
        <section class="agent-chat"><div><b id="agentSelected">عمر — مدير التشغيل</b><div class="agent-result-meta">وضع التحليل فقط • يتطلب إعداد مفتاح مجاني على الخادم</div></div><div class="agent-messages" id="agentMessages"><div class="agent-message assistant">أهلاً بك. اختر موظفاً واكتب له المهمة. لن أزعم تنفيذ أي إجراء خارجي.</div></div><form class="agent-form" id="agentForm"><textarea id="agentTask" maxlength="6000" placeholder="اكتب المهمة أو السؤال..."></textarea><div class="agent-chat-actions"><button class="primary" id="agentSend" type="submit">إرسال</button><button class="secondary" id="agentRunTask" type="button">تنفيذ كمهمة AI</button></div></form></section>
      </div>
      <div class="notice">البيانات الحساسة ومفاتيح API وكلمات المرور ممنوع إدخالها. سارة الشخصية لها مساحة مستقلة. مهام فريق الشركة تُحفظ في قاعدة البيانات وتُشغّل عند الطلب؛ لا توجد إجراءات خارجية تلقائية أو اتصال مباشر بأنظمة الإنتاج.</div>
    </section>`);
  const choices = $("#agentChoices");
  choices.innerHTML = teamRoles.map(r => '<button class="agent-choice '+(r[0]===state.employee?'active':'')+'" data-employee="'+r[0]+'"><b>'+esc(r[1])+'</b><small>'+esc(r[2])+'</small></button>').join("");
  $("#agentEndpoint").value = state.endpoint;
  async function loadTeam() {
    state.companyId=window.workforceActiveCompanyId||state.companyId;
    const url=endpoint("/api/workforce");
    const r=await fetch(url,{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"bootstrap",companyId:state.companyId})});
    const d=await r.json();
    if(!r.ok) throw new Error(d.message||d.error||"تعذر تحميل بيانات الفريق");
    if(window.workforceApplyBootstrap) window.workforceApplyBootstrap(d);
    state.meetings=d.meetings||[];renderMeetings();
    state.companyId=d.company?.id||"";
    teamRoles=(d.agents||[]).map(a=>[a.id,a.name,a.role]);
    if(!teamRoles.some(x=>x[0]===state.employee))state.employee=teamRoles[0]?.[0]||"";
    choices.innerHTML=teamRoles.map(r=>'<button class="agent-choice '+(r[0]===state.employee?'active':'')+'" data-employee="'+esc(r[0])+'"><b>'+esc(r[1])+'</b><small>'+esc(r[2])+'</small></button>').join("")||'<p class="notice">أنشئ شركة أولاً من لوحة القيادة ليتم تجهيز الموظفين.</p>';
    if(state.employee){const active=teamRoles.find(x=>x[0]===state.employee);$("#agentSelected").textContent=active[1]+" — "+active[2];loadEmployeeHistory().catch(()=>{});}
    $("#agentStatus").textContent="قاعدة بيانات الفريق متصلة • "+(d.agents||[]).length+" موظفاً";
    return d;
  }
  window.agentLoadTeam=loadTeam;
  function addMessage(text, who, meta="") {
    const el = document.createElement("div");
    el.className = "agent-message " + who;
    el.textContent = text + (meta ? "\n\n"+meta : "");
    $("#agentMessages").appendChild(el);
    $("#agentMessages").scrollTop = $("#agentMessages").scrollHeight;
  }
  function endpoint(path) {
    if (location.protocol === "https:" || location.protocol === "http:") return path;
    return "https://ai-workforce-free.vercel.app" + path;
  }
  choices.addEventListener("click", e => {
    const b=e.target.closest("[data-employee]"); if(!b)return;
    state.employee=b.dataset.employee;
    choices.querySelectorAll(".agent-choice").forEach(x=>x.classList.toggle("active",x===b));
    const r=teamRoles.find(x=>x[0]===state.employee); $("#agentSelected").textContent=r[1]+" — "+r[2];
    $("#agentMessages").innerHTML="";
    loadEmployeeHistory().catch(err=>addMessage("تعذر تحميل المحادثة السابقة: "+err.message,"assistant"));
  });
  $("#agentEndpoint").value="";
  $("#agentEndpoint").disabled=true;
  $("#agentEndpoint").placeholder="يتم استخدام عنوان النسخة الحالية تلقائياً";
  $("#saveEndpoint").hidden=true;
  $("#saveEndpoint").onclick=()=>{localStorage.removeItem("aw_api_url");$("#agentStatus").textContent="يستخدم عنوان الخادم الآمن لنفس النسخة.";};
  $("#agentHealth").onclick=async()=>{
    const url=endpoint("/api/health");
    if(!url){$("#agentStatus").textContent="أدخل رابط خادم منشور أولاً؛ التطبيق المحلي لا يحتوي على خادم.";return;}
    $("#agentStatus").textContent="جارٍ الفحص...";
    try{const r=await fetch(url);const d=await r.json();$("#agentStatus").textContent=d.ok?(d.checks?.modelConfigured&&d.checks?.saraDatabaseConfigured&&d.checks?.workforceDatabaseConfigured?"إعدادات الخادم موجودة؛ لم يتم اختبار اتصال قواعد البيانات أو استجابة Gemini.":"الخادم متصل، لكن بعض الإعدادات الأساسية غير مكتملة."):"تعذر الفحص.";await loadTeam();}catch(e){$("#agentStatus").textContent="تعذر الوصول للخادم. تحقق من الرابط والإنترنت.";}
  };
  async function loadEmployeeHistory(){
    $("#agentMessages").innerHTML="";
    if(!state.employee||!state.companyId)return;
    const r=await fetch(endpoint("/api/workforce"),{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"agent.history",companyId:state.companyId,agentId:state.employee})});
    const d=await r.json();if(!r.ok)throw new Error(d.message||d.error);
    (d.messages||[]).forEach(m=>addMessage(m.content,m.sender_type==="user"?"user":"assistant"));
  }
  function renderMeetings(){
    const el=$("#meetingList");if(!el)return;
    el.innerHTML=(state.meetings||[]).length?state.meetings.map(m=>'<div class="file-row"><div><b>'+esc(m.title)+'</b><small>'+esc(new Date(m.starts_at).toLocaleString("ar-EG"))+' • '+esc(m.agenda||"بدون جدول أعمال")+'</small>'+(m.summary?'<details><summary>محضر الاجتماع</summary><p>'+esc(m.summary)+'</p></details>':'')+'</div><div><span class="pill">'+({scheduled:"مجدول",in_progress:"جارٍ",completed:"انتهى",cancelled:"ملغي"}[m.status]||m.status)+'</span>'+(m.status!=="completed"&&m.status!=="cancelled"?'<button class="secondary" data-meeting-run="'+esc(m.id)+'">ابدأ اجتماع AI</button>':'')+'</div></div>').join(""):'<p class="agent-status">لا توجد اجتماعات مجدولة بعد.</p>';
  }
  $("#meetingList").addEventListener("click",async e=>{const b=e.target.closest("[data-meeting-run]");if(!b)return;if(!confirm("سيُنشأ نقاش ومحضر بواسطة وكلاء الذكاء الاصطناعي المشاركين. هل تبدأ؟"))return;b.disabled=true;b.textContent="جارٍ عقد الاجتماع...";try{const r=await fetch(endpoint("/api/workforce"),{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"meeting.run",companyId:state.companyId,id:b.dataset.meetingRun})});const d=await r.json();if(!r.ok)throw new Error(d.message||d.error);state.meetings=state.meetings.map(m=>m.id===d.meeting.id?d.meeting:m);renderMeetings();addMessage("انتهى اجتماع الذكاء الاصطناعي: "+d.meeting.title+"\\n\\n"+d.summary,"assistant","محضر محفوظ • "+d.model);}catch(err){alert("تعذر عقد الاجتماع: "+err.message);b.disabled=false;b.textContent="ابدأ اجتماع AI";}});
  $("#createMeeting").onclick=async()=>{
    const title=prompt("عنوان الاجتماع");if(!title)return;
    const agenda=prompt("جدول الأعمال / المطلوب من الاجتماع","مراجعة التقدم والعوائق وتوزيع المهام")||"";
    const when=prompt("موعد الاجتماع (YYYY-MM-DDTHH:MM) بالتوقيت المحلي",new Date(Date.now()+3600000).toISOString().slice(0,16));if(!when)return;
    const ids=teamRoles.map(x=>x[0]);
    try{const r=await fetch(endpoint("/api/workforce"),{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"meeting.create",companyId:state.companyId,title,agenda,startsAt:new Date(when).toISOString(),agentIds:ids})});const d=await r.json();if(!r.ok)throw new Error(d.message||d.error);state.meetings.unshift(d.meeting);renderMeetings();addMessage("تم جدولة اجتماع الفريق: "+title+" — "+new Date(d.meeting.starts_at).toLocaleString("ar-EG"),"assistant");}catch(err){alert("تعذر إنشاء الاجتماع: "+err.message)}
  };
  $("#agentRunTask").onclick=async()=>{
    const task=$("#agentTask").value.trim();if(!task||state.busy)return;
    if(!state.companyId||!state.employee)return addMessage("اختر الشركة والموظف أولاً.","assistant");
    state.busy=true;$("#agentRunTask").disabled=true;addMessage("طلب تنفيذ: "+task,"user");$("#agentTask").value="";
    try{
      const headers={"Content-Type":"application/json"};
      const cr=await fetch(endpoint("/api/workforce"),{method:"POST",credentials:"include",headers,body:JSON.stringify({action:"task.create",companyId:state.companyId,agentId:state.employee,title:task.slice(0,240),description:task,priority:"normal"})});
      const cd=await cr.json();if(!cr.ok)throw new Error(cd.message||cd.error);
      const rr=await fetch(endpoint("/api/workforce"),{method:"POST",credentials:"include",headers,body:JSON.stringify({action:"task.run",companyId:state.companyId,id:cd.task.id})});
      const rd=await rr.json();if(!rr.ok)throw new Error(rd.message||rd.error);
      addMessage(rd.answer,"assistant","مهمة مسجلة ومراجعة • "+rd.taskId+" • نموذج "+rd.model+" • تحليل AI فقط، دون تنفيذ خارجي.");
    }catch(err){addMessage("تعذر تنفيذ المهمة: "+err.message,"assistant");}
    finally{state.busy=false;$("#agentRunTask").disabled=false;}
  };
  $("#agentForm").onsubmit=async e=>{
    e.preventDefault();if(state.busy)return;
    const message=$("#agentTask").value.trim();if(!message)return;
    if(!state.companyId||!state.employee){addMessage("اختر شركة وأنشئ فريق الموظفين أولاً.","assistant");return;}
    addMessage(message,"user");$("#agentTask").value="";
    state.busy=true;$("#agentSend").disabled=true;$("#agentSend").textContent="الموظف يكتب...";
    try{
      const r=await fetch(endpoint("/api/workforce"),{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"agent.chat",companyId:state.companyId,agentId:state.employee,message})});
      const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"تعذر الحصول على رد الموظف");
      addMessage(d.answer,"assistant","محادثة محفوظة • "+d.model);
    }catch(err){addMessage("تعذر الرد: "+err.message,"assistant");}
    finally{state.busy=false;$("#agentSend").disabled=false;$("#agentSend").textContent="إرسال";}
  };
  loadTeam().then(()=>loadEmployeeHistory()).catch(e=>$("#agentStatus").textContent="تعذر تحميل بيانات الفريق: "+e.message);
})();
