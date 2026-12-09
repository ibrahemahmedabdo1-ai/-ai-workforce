(() => {
  const $=s=>document.querySelector(s);
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const code=()=>localStorage.getItem("aw_access_code")||"";
  const company=()=>localStorage.getItem("aw_company_id")||"otpprovider";
  let employees=[];
  let activeAgentId=null;
  const photoFallback={
    e0:"https://randomuser.me/api/portraits/men/32.jpg",e1:"https://randomuser.me/api/portraits/women/44.jpg",
    e2:"https://randomuser.me/api/portraits/men/46.jpg",e3:"https://randomuser.me/api/portraits/women/68.jpg",
    e4:"https://randomuser.me/api/portraits/women/21.jpg",e5:"https://randomuser.me/api/portraits/men/52.jpg",
    e6:"https://randomuser.me/api/portraits/women/32.jpg",e7:"https://randomuser.me/api/portraits/men/75.jpg",
    e8:"https://randomuser.me/api/portraits/women/55.jpg",e9:"https://randomuser.me/api/portraits/men/15.jpg",
    e10:"https://randomuser.me/api/portraits/women/12.jpg",e11:"https://randomuser.me/api/portraits/men/22.jpg",
    e12:"https://randomuser.me/api/portraits/men/64.jpg",e13:"https://randomuser.me/api/portraits/women/65.jpg",
    e14:"https://randomuser.me/api/portraits/men/41.jpg",e15:"https://randomuser.me/api/portraits/women/79.jpg","ag_06dfb145-a11a-4c70-a18b-1879c4243c95":"https://randomuser.me/api/portraits/men/18.jpg","ag_26bdc75c-bfab-4cd3-ba10-22724f3c62f0":"https://randomuser.me/api/portraits/women/19.jpg","ag_7557186f-5a58-4e14-afac-72f77b1400d5":"https://randomuser.me/api/portraits/men/24.jpg","ag_d23eb9a4-c766-49f6-9c9a-f6b8823ea15a":"https://randomuser.me/api/portraits/women/27.jpg","ag_e5852845-e280-456d-b094-04c303ac8534":"https://randomuser.me/api/portraits/men/38.jpg","ag_e77a4401-d377-4cd5-bf91-1ac250b1b4a1":"https://randomuser.me/api/portraits/women/37.jpg"
  };
  const flag=n=>({"مصر":"🇪🇬","السعودية":"🇸🇦","كندا":"🇨🇦","اليابان":"🇯🇵","إندونيسيا":"🇮🇩","روسيا":"🇷🇺","البرازيل":"🇧🇷","الإمارات":"🇦🇪","ألمانيا":"🇩🇪","نيجيريا":"🇳🇬","إسبانيا":"🇪🇸","فرنسا":"🇫🇷","الأردن":"🇯🇴","المملكة المتحدة":"🇬🇧","المغرب":"🇲🇦","الهند":"🇮🇳","تونس":"🇹🇳","تركيا":"🇹🇷","لبنان":"🇱🇧","بولندا":"🇵🇱"}[n]||"🌐");
  const gradeLabels={"Junior":"مبتدئ","Mid-Level":"متوسط","Senior":"خبير","Expert":"خبير متقدم","Lead":"قيادي"};
  const nav=$('[data-view="office"]');
  if(!nav||$("#view-hr"))return;
  if(!$(`[data-view="hr"]`)) nav.insertAdjacentHTML("afterend",'<button class="nav" data-view="hr">♙ <span>الموارد البشرية</span><em>22</em></button>');
  const main=$("main.main");
  main.insertAdjacentHTML("beforeend",`
    <section id="view-hr" class="view">
      <div class="toolbar"><div><h2>الموارد البشرية — Code Empire / OTPProvider</h2><p>ملفات تعريف وسير افتراضية لوكلاء الذكاء الاصطناعي، مع درجات وميزانيات وسجل ترقيات.</p></div><button class="secondary" id="hrRefresh">تحديث القائمة</button></div>
      <div class="notice">تنبيه: هذه شخصيات اصطناعية وليست موظفين بشريين. الصور رمزية، والعمر والجنسية والتعليم والخبرة بيانات تمثيلية وليست هويات أو شهادات حقيقية. المبالغ ميزانيات تشغيل افتراضية وليست رواتب مدفوعة.</div>
      <div class="hr-stats" id="hrStats"></div>
      <div class="hr-company-tree" id="hrCompanyTree"><div class="panel empty">جارٍ تحميل الشركات والمشروعات الفعلية...</div></div>
      <div class="hr-filters"><input id="hrSearch" placeholder="ابحث بالاسم أو الدور أو المهارات"><select id="hrDepartment"><option value="all">كل الأقسام</option></select></div>
      <div class="hr-grid" id="hrGrid"><div class="panel empty">جارٍ تحميل الملفات...</div></div>
      <dialog id="hrDialog" class="hr-dialog"><form id="hrForm"><div class="modal-head"><h3 id="hrDialogTitle">ملف الموظف</h3><button type="button" class="icon-btn" id="hrClose">×</button></div><div id="hrFormBody"></div><div class="modal-actions"><button type="button" class="secondary" id="hrCancel">إلغاء</button><button class="primary" type="submit" id="hrSave">حفظ الملف والترقية</button></div></form></dialog>
    </section>`);
  const link=document.createElement("link");link.rel="stylesheet";link.href="hr.css?v=1";document.head.appendChild(link);
  async function api(action,payload={}){const r=await fetch(location.origin+"/api/workforce",{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":code()},body:JSON.stringify({action,...payload,companyId:company()})});const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"تعذر الاتصال بالموارد البشرية");return d}
  function personPhoto(e){return e.profile_json?.photoUrl&&e.profile_json.photoUrl.includes("randomuser.me")&&!e.profile_json.photoUrl.includes("/lego/")?e.profile_json.photoUrl:(photoFallback[e.id]||"https://randomuser.me/api/portraits/lego/1.jpg")}
  function render(){
    const total=employees.reduce((s,e)=>s+Number(e.monthly_budget_usd||0),0);
    const avg=employees.length?total/employees.length:0;
    $("#hrStats").innerHTML='<div><b>'+employees.length+'</b><small>وكلاء في الشركة النشطة</small></div><div><b>$'+total.toLocaleString("en-US")+'</b><small>إجمالي الميزانية الشهرية</small></div><div><b>$'+avg.toFixed(0)+'</b><small>متوسط الميزانية لكل وكيل</small></div><div><b>'+employees.filter(e=>e.grade==="Senior"||e.grade==="Expert"||e.grade==="Lead").length+'</b><small>درجات متقدمة</small></div>';
    const dept=$("#hrDepartment"),selected=dept.value;
    dept.innerHTML='<option value="all">كل الأقسام</option>'+[...new Set(employees.map(e=>e.department))].sort().map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join("");
    if([...dept.options].some(o=>o.value===selected))dept.value=selected;
    const q=($("#hrSearch").value||"").toLowerCase(),d=dept.value;
    const rows=employees.filter(e=>(d==="all"||e.department===d)&&[e.name,e.role,e.department,JSON.stringify(e.profile_json?.skills||[])].join(" ").toLowerCase().includes(q));
    $("#hrGrid").innerHTML=rows.map(e=>{
      const p=e.profile_json||{};
      return '<button class="hr-card" data-hr-id="'+esc(e.id)+'"><img src="'+esc(personPhoto(e))+'" alt="" onerror="this.src=\'https://randomuser.me/api/portraits/lego/1.jpg\'"><div class="hr-card-main"><b>'+esc(p.fullName||e.name)+'</b><small>'+esc(e.role)+' · '+esc(e.department)+'</small><span>الجنسية: '+esc(flag(p.nationality))+' '+esc(p.nationality||"غير محددة")+'</span><span>المشروع: '+esc(e.project_name||"غير مخصص")+'</span><span>'+esc(gradeLabels[e.grade]||e.grade)+' · '+Number(e.experience_years||0)+' سنة خبرة افتراضية</span><strong>$'+Number(e.monthly_budget_usd||0).toLocaleString("en-US")+' / شهر</strong></div><span class="hr-open">عرض CV</span></button>'
    }).join("")||'<div class="panel empty">لا توجد نتائج مطابقة.</div>';
  }
  async function refresh(){employees=[];$("#hrGrid").innerHTML='<div class="panel empty">جارٍ تحميل ملفات الموظفين...</div>';try{const d=await api("hr.snapshot");employees=d.employees||[];render()}catch(e){$("#hrGrid").innerHTML='<div class="panel empty">'+esc(e.message)+'</div>';$("#hrStats").innerHTML="";}try{const [c,p]=await Promise.all([api("companies.list"),api("projects.list")]);const companies=c.companies||[],projects=p.projects||[];const active=companies.find(x=>x.id===company());$("#hrCompanyTree").innerHTML='<div class="hr-parent"><b>الشركات المتاحة</b><small>'+companies.length+' شركة بصلاحية وصول</small></div><div class="hr-projects">'+(companies.map(x=>'<span>'+esc(x.name)+' · '+Number(x.agent_count||0)+' موظف · '+Number(x.task_count||0)+' مهمة</span>').join("")||'<span>لا توجد شركات متاحة</span>')+'</div><div class="hr-child"><b>مشروعات الشركة النشطة: '+esc(active?.name||company())+'</b><small>'+projects.length+' مشروعًا مسجلاً</small></div><div class="hr-projects">'+(projects.map(x=>'<span>'+esc(x.name)+' · '+esc(x.company_name||"")+'</span>').join("")||'<span>لا توجد مشروعات مسجلة لهذه الشركة</span>')+'</div>'}catch(e){$("#hrCompanyTree").innerHTML='<div class="panel empty">تم تحميل ملفات الموظفين، لكن تعذر تحميل الشركات أو المشروعات: '+esc(e.message)+'</div>'}}
  function openProfile(id){
    const e=employees.find(x=>x.id===id);if(!e)return;
    activeAgentId=id;
    const p=e.profile_json||{};
    const fields=[
      ["fullName","الاسم الكامل",p.fullName||e.name],["age","العمر",p.age??""],["gender","النوع",p.gender||""],
      ["nationality","الجنسية",p.nationality||""],["city","المدينة",p.city||""],["education","التعليم والمؤهل الافتراضي",p.education||""],
      ["languages","اللغات (افصل بفاصلة)",(p.languages||[]).join(", ")],["skills","المهارات (افصل بفاصلة)",(p.skills||[]).join(", ")],
      ["bio","السيرة والمسؤوليات",p.bio||""],["photoUrl","رابط الصورة الرمزية",p.photoUrl||personPhoto(e)]
    ];
    $("#hrDialogTitle").textContent="السيرة الذاتية — "+(p.fullName||e.name);
    $("#hrFormBody").innerHTML='<input type="hidden" name="agentId" value="'+esc(e.id)+'"><div class="hr-profile-warning">ملف اصطناعي لوكيل AI — لا يمثل شخصاً حقيقياً ولا مؤهلاً دراسياً حقيقياً.</div><h4>الحضور والانصراف</h4><div class="hr-fields"><div class="hr-field"><span id="hrAttendanceStatus">جارٍ تحميل حالة الحضور...</span><div><button type="button" class="secondary" id="hrCheckIn">تسجيل حضور</button> <button type="button" class="secondary" id="hrCheckOut">تسجيل انصراف</button></div></div></div><div class="hr-fields">'+fields.map(([n,l,v])=>'<label class="hr-field"><span>'+l+'</span><'+(n==="education"||n==="bio"||n==="skills"?"textarea":"input")+' name="'+n+'" '+(n==="age"?'type="number" min="18" max="90"':'')+((n==="education"||n==="bio"||n==="skills")?'>'+esc(v)+'</textarea>':' value="'+esc(v)+'">')+'</label>').join("")+'</div><h4>نموذج الذكاء الاصطناعي</h4><div class="hr-fields"><label class="hr-field"><span>النموذج حسب الدور والتكلفة</span><select name="modelId"><option value="gemini-3.5-flash-lite" '+((p.modelId||"gemini-3.5-flash-lite")==="gemini-3.5-flash-lite"?"selected":"")+' >Flash-Lite — سريع واقتصادي</option><option value="gemini-3.5-flash" '+(p.modelId==="gemini-3.5-flash"?"selected":"")+' >Flash — متوازن</option><option value="gemini-3.8-flash" '+(p.modelId==="gemini-3.8-flash"?"selected":"")+' >Flash 3.8 — تحليل أعمق</option></select></label></div><h4>الدرجة والخبرة والميزانية</h4><div class="hr-fields"><label class="hr-field"><span>الدرجة الوظيفية</span><select name="grade">'+Object.entries(gradeLabels).map(([v,l])=>'<option value="'+v+'" '+(e.grade===v?'selected':'')+'>'+l+'</option>').join("")+'</select></label><label class="hr-field"><span>سنوات الخبرة الافتراضية</span><input name="experienceYears" type="number" min="0" max="30" step=".5" value="'+Number(e.experience_years||0)+'"></label><label class="hr-field"><span>الميزانية الشهرية بالدولار</span><input name="monthlyBudgetUsd" type="number" min="0" max="10000" step="10" value="'+Number(e.monthly_budget_usd||0)+'"></label><label class="hr-field"><span>سبب التعديل أو الترقية</span><input name="reason" maxlength="300" value="مراجعة أداء وترقية افتراضية"></label></div><h4>سجل تغييرات الميزانية</h4><div class="hr-history">'+(e.salary_history||[]).slice().reverse().map(x=>'<div><b>$'+Number(x.monthlyBudgetUSD||0)+'</b><small>'+esc(x.effectiveDate||"")+' · '+esc(x.reason||"تحديث")+'</small></div>').join("")+'</div>';
    $("#hrDialog").showModal();
    loadAttendance(id,e.status==="active");
  }
  async function loadAttendance(id,isActive=true){
    const status=$("#hrAttendanceStatus"),checkIn=$("#hrCheckIn"),checkOut=$("#hrCheckOut");
    if(!status||!checkIn||!checkOut)return;
    try{
      const d=await api("attendance.current",{agentId:id}),record=d.attendance;
      status.textContent=record?"حاضر منذ "+new Date(record.check_in).toLocaleString("ar-EG"):"غير مسجل حضور حاليًا";
      checkIn.disabled=!!record||!isActive;checkOut.disabled=!record;
      if(!isActive)status.textContent+=" · الموظف غير نشط";
    }catch(err){status.textContent="تعذر تحميل الحضور: "+err.message;checkIn.disabled=true;checkOut.disabled=true}
  }
  $("#hrCheckIn").onclick=async()=>{const btn=$("#hrCheckIn");btn.disabled=true;try{await api("attendance.checkin",{agentId:activeAgentId});await loadAttendance(activeAgentId,true)}catch(err){alert(err.message);await loadAttendance(activeAgentId,false)}};
  $("#hrCheckOut").onclick=async()=>{const btn=$("#hrCheckOut");btn.disabled=true;try{await api("attendance.checkout",{agentId:activeAgentId});await loadAttendance(activeAgentId,true)}catch(err){alert(err.message);await loadAttendance(activeAgentId,true)}};
  $("#hrGrid").addEventListener("click",e=>{const b=e.target.closest("[data-hr-id]");if(b)openProfile(b.dataset.hrId)});
  $("#hrSearch").addEventListener("input",render);$("#hrDepartment").addEventListener("change",render);
  $("#hrRefresh").onclick=refresh;$("#hrClose").onclick=()=>$("#hrDialog").close();$("#hrCancel").onclick=()=>$("#hrDialog").close();
  $("#hrForm").onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.currentTarget),get=k=>String(f.get(k)||"");
    const parseList=k=>get(k).split(",").map(x=>x.trim()).filter(Boolean);
    const profile={fullName:get("fullName"),age:get("age"),gender:get("gender"),nationality:get("nationality"),city:get("city"),education:get("education"),languages:parseList("languages"),skills:parseList("skills"),bio:get("bio"),photoUrl:get("photoUrl"),modelId:get("modelId")};
    const btn=$("#hrSave");btn.disabled=true;
    try{await api("hr.profile.update",{agentId:get("agentId"),profile,grade:get("grade"),experienceYears:Number(get("experienceYears")),monthlyBudgetUsd:Number(get("monthlyBudgetUsd")),reason:get("reason")});$("#hrDialog").close();await refresh();}
    catch(err){alert(err.message)}finally{btn.disabled=false}
  };
  document.addEventListener("click",e=>{const n=e.target.closest('[data-view="hr"]');if(n){$("#pageTitle").textContent="الموارد البشرية";refresh()}});
  window.addEventListener("storage",e=>{if(e.key==="aw_company_id"&&$("#view-hr").classList.contains("active"))refresh()});
  refresh();
})();