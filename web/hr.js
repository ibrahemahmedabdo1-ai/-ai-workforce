(() => {
  const $=s=>document.querySelector(s);
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const code=()=>localStorage.getItem("aw_access_code")||"";
  const company=()=>localStorage.getItem("aw_company_id")||"otpprovider";
  let employees=[];
  let activeAgentId=null;
  function nationalityTone(n){const s=String(n||"").toLowerCase();if(/مصر|مصري|مصرية|السعود|إمارات|أردن|لبنان|مغرب|تونس|عراق|سوريا|يمن|قطر|كويت|عمان|بحرين|egypt|arab|saudi|emirati|jordan|lebanon|morocc|tunis|iraq|syria|yemen|qatar|kuwait|oman/.test(s))return "ae5d29";if(/نيجير|غانا|كينيا|أفريقيا|niger|ghana|kenya|africa/.test(s))return "614335";if(/الهند|باكستان|بنغلادش|إندونيس|india|pakistan|bangladesh|indonesia/.test(s))return "ae5d29";if(/اليابان|كوريا|الصين|تايلند|فيتنام|japan|korea|china|thailand|vietnam/.test(s))return "edb98a";if(/روسيا|ألمانيا|فرنسا|إسبانيا|بريطانيا|المملكة المتحدة|كندا|بولندا|أوكرانيا|تركيا|russia|german|france|spain|brit|canada|poland|ukraine|turkey/.test(s))return "ffdbb4";if(/البرازيل|المكسيك|كولومبيا|brazil|mexic|colombia/.test(s))return "d08b5b";return "d08b5b";}
  function avatarUrl(person){const p=person.profile_json||person.profile||{};const n=p.nationality||person.nationality||"";const custom=p.photoUrl||person.photo||"";if(custom&&!/randomuser\.me|dicebear\.com/.test(custom))return custom;const seed=encodeURIComponent((person.id||"agent")+"-"+(p.fullName||person.name||"AI"));return "https://api.dicebear.com/9.x/avataaars/svg?seed="+seed+"&skinColor="+nationalityTone(n)+"&backgroundColor=1b2b42";}
  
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
  function personPhoto(e){return avatarUrl(e)}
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
      return '<button class="hr-card" data-hr-id="'+esc(e.id)+'"><img class="hr-person-photo" src="'+esc(personPhoto(e))+'" alt="" onerror="this.onerror=null;this.src=\'https://api.dicebear.com/9.x/avataaars/svg?seed=AI-employee&backgroundColor=1b2b42\'"><div class="hr-card-main"><b>'+esc(p.fullName||e.name)+'</b><small>'+esc(e.role)+' · '+esc(e.department)+'</small><span>الجنسية: '+esc(flag(p.nationality))+' '+esc(p.nationality||"غير محددة")+'</span><span>المشروع: '+esc(e.project_name||"غير مخصص")+'</span><span>'+esc(gradeLabels[e.grade]||e.grade)+' · '+Number(e.experience_years||0)+' سنة خبرة افتراضية</span><strong>$'+Number(e.monthly_budget_usd||0).toLocaleString("en-US")+' / شهر</strong></div><span class="hr-open">عرض CV</span></button>'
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