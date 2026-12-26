(() => {
  function avatarUrl(person){return window.AWAvatar.url(person)}
  const photoTargets=new Set(["ce-secretary","agent_otp_multilingual_support","ce-product","ce-backend","ce-uxr","ce-mobile","ce-eng-lead","ce-uiux"]),photoCache=new Map();
  async function hydratePhotos(){const imgs=[...document.querySelectorAll("[data-photo-agent]")],ids=[...new Set(imgs.map(x=>x.dataset.photoAgent).filter(Boolean))];await Promise.all(ids.map(async id=>{const key=(localStorage.getItem("aw_company_id")||"code-empire")+":"+id;if(!photoCache.has(key)){const pending=fetch(location.origin+"/api/image",{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":localStorage.getItem("aw_access_code")||""},body:JSON.stringify({action:"employee.photo",agentId:id,companyId:localStorage.getItem("aw_company_id")||"code-empire"})}).then(async r=>{const d=await r.json();return r.ok?d.photoUrl:null}).catch(()=>null);photoCache.set(key,pending)}const photo=await photoCache.get(key);if(photo)document.querySelectorAll('[data-photo-agent="'+CSS.escape(id)+'"]').forEach(img=>{img.src=photo})}))}
  
  const team = [
    {id:"e0",name:"عمر حسام",role:"مدير التشغيل",age:32,gender:"ذكر",nationality:"مصري",city:"القاهرة",languages:"العربية • الإنجليزية",shift:"09:00–17:00",bio:"ينسق الأولويات ويوزع العمل ويراجع تسليمات الفريق."},
    {id:"e1",name:"ليلى عادل",role:"دعم عربي أول",age:29,gender:"أنثى",nationality:"مصرية",city:"الإسكندرية",languages:"العربية • الإنجليزية",shift:"08:00–16:00",bio:"تتولى تحليل استفسارات العملاء وصياغة ردود الدعم."},
    {id:"e2",name:"كريم نبيل",role:"دعم عربي ثانٍ",age:31,gender:"ذكر",nationality:"مصري",city:"الجيزة",languages:"العربية • الإنجليزية",shift:"16:00–00:00",bio:"يتابع الحالات العربية ويجهز خطوات الحل والتصعيد."},
    {id:"e3",name:"إيما ويليامز",role:"دعم إنجليزي",age:30,gender:"أنثى",nationality:"بريطانية",city:"لندن",languages:"الإنجليزية • العربية",shift:"10:00–18:00",bio:"تتعامل مع تذاكر الدعم الإنجليزية وتراجع وضوح الردود."},
    {id:"e4",name:"نور حسن",role:"متابعة التذاكر",age:27,gender:"أنثى",nationality:"مصرية",city:"المنصورة",languages:"العربية • الإنجليزية",shift:"12:00–20:00",bio:"ترتب التذاكر حسب الأولوية ووقت الانتظار."},
    {id:"e5",name:"أحمد فتحي",role:"تشغيل OTP",age:34,gender:"ذكر",nationality:"مصري",city:"القاهرة",languages:"العربية • الإنجليزية",shift:"00:00–08:00",bio:"يراجع تدفقات OTP وحالات الطلبات وأدلة التسليم."},
    {id:"e6",name:"مريم سمير",role:"WhatsApp والموردون",age:28,gender:"أنثى",nationality:"مصرية",city:"طنطا",languages:"العربية • الإنجليزية",shift:"08:00–16:00",bio:"تتابع حالة الموردين وإيصالات تسليم WhatsApp."},
    {id:"e7",name:"يوسف طارق",role:"معالجة فشل التسليم",age:30,gender:"ذكر",nationality:"مصري",city:"الإسماعيلية",languages:"العربية • الإنجليزية",shift:"16:00–00:00",bio:"يشخص الفشل ويقترح إعادة المحاولة الآمنة دون تكرار الخصم."},
    {id:"e8",name:"سلمى فاروق",role:"المدفوعات",age:33,gender:"أنثى",nationality:"مصرية",city:"القاهرة",languages:"العربية • الإنجليزية",shift:"09:00–17:00",bio:"تراجع المدفوعات والتسويات وتعد تقارير مالية للموافقة."},
    {id:"e9",name:"محمود أشرف",role:"المحافظ والفواتير",age:35,gender:"ذكر",nationality:"مصري",city:"الزقازيق",languages:"العربية • الإنجليزية",shift:"09:00–17:00",bio:"يطابق حركات المحفظة والفواتير وسجلات التدقيق."},
    {id:"e10",name:"جنى مصطفى",role:"متابعة العملاء",age:26,gender:"أنثى",nationality:"مصرية",city:"الإسكندرية",languages:"العربية • الإنجليزية",shift:"10:00–18:00",bio:"تجهز خطط متابعة العملاء وتجديداتهم."},
    {id:"e11",name:"زياد خالد",role:"مراقبة النظام",age:32,gender:"ذكر",nationality:"مصري",city:"القاهرة",languages:"العربية • الإنجليزية",shift:"00:00–08:00",bio:"يراجع مؤشرات الصحة والأخطاء والتوافر."},
    {id:"e12",name:"خالد أمين",role:"الأمن والاحتيال",age:36,gender:"ذكر",nationality:"مصري",city:"الجيزة",languages:"العربية • الإنجليزية",shift:"20:00–04:00",bio:"يراجع مؤشرات الاحتيال والصلاحيات وسجلات الدخول."},
    {id:"e13",name:"دينا شريف",role:"الجودة والاختبارات",age:29,gender:"أنثى",nationality:"مصرية",city:"القاهرة",languages:"العربية • الإنجليزية",shift:"09:00–17:00",bio:"تكتب حالات اختبار قابلة للتكرار وتوثق النتائج."},
    {id:"e14",name:"مصطفى جلال",role:"المراجعة المالية",age:37,gender:"ذكر",nationality:"مصري",city:"أسيوط",languages:"العربية • الإنجليزية",shift:"11:00–19:00",bio:"يراجع المطابقات والاستثناءات باستقلالية."},
    {id:"e15",name:"ملك إبراهيم",role:"التسويق والمبيعات",age:25,gender:"أنثى",nationality:"مصرية",city:"القاهرة",languages:"العربية • الإنجليزية",shift:"10:00–18:00",bio:"تقترح محتوى وعروضاً وخطط اكتساب دون إطلاق حملات."},
    {id:"e16",name:"سارة إبراهيم",role:"السكرتيرة الشخصية",age:28,gender:"أنثى",nationality:"مصرية",city:"القاهرة",languages:"العربية • الإنجليزية",shift:"حسب جدول المالك",bio:"تنظم مواعيد المالك ومهامه وتنسق أعماله الشخصية. لا تنفذ إجراءً خارجياً دون موافقته.",personal:true}
  ];
  const unique = new Set(team.map(x=>x.name.trim().toLocaleLowerCase("ar")));
  if(unique.size!==team.length) throw new Error("Duplicate employee names in office profile registry");
  const statusText={working:"يعمل الآن",waiting:"بانتظار مهمة",paused:"معطل",attention:"يحتاج تدخلاً",idle:"جاهز"};
  let lastSnapshot=[];
  const $=s=>document.querySelector(s);
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function getState(p){
    if(p.personal)return "idle";
    if(String(p.status||"active").toLowerCase()!=="active")return "paused";
    if(p.last_run_status==="running"||p.task_status==="in_progress")return "working";
    if(p.last_run_status==="failed"||p.task_status==="blocked")return "attention";
    if(Number(p.queued_count)>0||p.task_status==="review")return "waiting";
    return "idle";
  }
  function draw(){
    if(!document.getElementById("office-photo-fallback-style")){const style=document.createElement("style");style.id="office-photo-fallback-style";style.textContent=".photo-fallback{display:none;width:70px;height:70px;place-items:center;border-radius:15px;background:linear-gradient(135deg,#24445b,#344b70);color:#e5f2ff;font-size:26px;font-weight:800}.office-photo img{display:block}@media(max-width:620px){.photo-fallback{width:62px;height:62px}}";document.head.appendChild(style);}
    const source=lastSnapshot;const countEl=$("#officeCount");
    const stats={working:0,waiting:0,paused:0,attention:0,idle:0};
    const people=source.map(p=>{const x=p.profile_json||{};const fallback=team.find(t=>t.id===p.id)||{};return {id:p.id,name:p.name||fallback.name||'موظف',role:p.role||fallback.role||'موظف ذكاء اصطناعي',age:x.age??fallback.age??'—',gender:x.gender||fallback.gender||'—',nationality:x.nationality||fallback.nationality||'—',city:x.city||fallback.city||'—',languages:Array.isArray(x.languages)?x.languages.join(' • '):(x.languages||fallback.languages||'—'),shift:'حسب جدول الورديات',photo:avatarUrl({id:p.id,name:p.name,profile_json:x,nationality:x.nationality||fallback.nationality}),bio:x.bio||fallback.bio||p.instructions||'',configured:p.status==='configured'};});
    if(countEl)countEl.textContent=people.length;
    if(!people.length){const summary=$("#officeSummary");if(summary)summary.innerHTML="<div><b>0</b><span>لا توجد بيانات محملة</span></div>";const grid=$("#officeGrid");if(grid)grid.innerHTML='<div class="panel empty">لا توجد بيانات موظفين لهذه الشركة. تحقق من اختيار الشركة واتصال قاعدة البيانات.</div>';return;}
    const cards=people.map(person=>{
      const p=source.find(x=>x.id===person.id)||{};
      const state=getState({...p,...person});
      stats[state]++;
      const activity=p.last_activity?new Date(p.last_activity).toLocaleString("ar-EG"):"لم يبدأ تشغيل مسجل";
      const task=p.task_title?esc(p.task_title):"لا توجد مهمة نشطة";
      return '<button class="office-card state-'+state+'" data-profile="'+person.id+'"><div class="office-photo"><img data-photo-agent="'+(esc(person.id))+'" src="'+esc(person.photo)+'" alt="صورة رمزية لـ '+esc(person.name)+'" loading="lazy"><i></i></div><div class="office-card-body"><div class="office-card-title"><b>'+esc(person.name)+'</b><span class="office-state '+state+'">'+(person.configured?'مهيأ — غير مفعل':statusText[state])+'</span></div><small>'+esc(person.role)+'</small><p>'+task+'</p><div class="office-last">آخر نشاط: '+esc(activity)+'</div>'+(person.id.startsWith("ai-reviewer")?'':'<span role="button" tabindex="0" class="office-toggle" data-toggle="'+esc(person.id)+'" data-on="'+(state==="paused"?"1":"0")+'">'+(state==="paused"?"▶ تشغيل":"■ إيقاف")+'</span>')+'</div></button>';
    }).join("");
    const summary=$("#officeSummary");
    if(summary)summary.innerHTML='<div><b>'+stats.working+'</b><span>يعمل الآن</span></div><div><b>'+stats.waiting+'</b><span>بانتظار مهمة</span></div><div><b>'+stats.idle+'</b><span>جاهز</span></div><div><b>'+stats.paused+'</b><span>معطل</span></div><div><b>'+stats.attention+'</b><span>يحتاج تدخلاً</span></div>';
    const grid=$("#officeGrid");if(grid)grid.innerHTML=cards;hydratePhotos();
  }
  async function refresh(){
    const code=localStorage.getItem("aw_access_code")||"";
    if(!code){$("#officeGrid").innerHTML='<div class="panel empty">أدخل رمز الوصول من تبويب تشغيل الموظفين لتحميل حالات الفريق.</div>';return}
    try{
      const r=await fetch(location.origin+"/api/workforce",{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":code},body:JSON.stringify({action:"office.snapshot",companyId:localStorage.getItem("aw_company_id")||"code-empire"})});
      const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"تعذر تحميل حالة المكتب");
      lastSnapshot=d.agents||[];draw();
    }catch(e){$("#officeGrid").innerHTML='<div class="panel empty">'+esc(e.message)+'</div>';}
  }
  function showProfile(id){
    const live=lastSnapshot.find(x=>x.id===id)||{},x=live.profile_json||{};const p=team.find(x=>x.id===id)||{id:live.id,name:live.name,role:live.role,age:x.age??'—',gender:x.gender||'—',nationality:x.nationality||'—',city:x.city||'—',languages:(x.languages||[]).join(' • '),shift:'حسب جدول الورديات',bio:x.bio||live.instructions||''};if(!p.id)return;const st=getState({...live,...p});
    $("#employeeProfileContent").innerHTML='<div class="profile-head"><img data-photo-agent="'+(esc(p.id))+'" src="'+esc(avatarUrl(p))+'" alt=""><div><h2>'+esc(p.name)+'</h2><p>'+esc(p.role)+'</p><span class="office-state '+st+'">'+statusText[st]+'</span></div></div><div class="profile-details"><div><small>العمر</small><b>'+p.age+' سنة</b></div><div><small>النوع</small><b>'+esc(p.gender)+'</b></div><div><small>الجنسية</small><b>'+esc(p.nationality)+'</b></div><div><small>المدينة</small><b>'+esc(p.city)+'</b></div><div><small>اللغات</small><b>'+esc(p.languages)+'</b></div><div><small>الوردية</small><b>'+esc(p.shift)+'</b></div></div><div class="profile-bio"><b>نبذة ومسؤوليات</b><p>'+esc(p.bio)+'</p><small>هوية افتراضية لموظف ذكاء اصطناعي — ليست بيانات شخص حقيقي.</small></div><div class="profile-task"><small>آخر مهمة</small><b>'+esc(live.task_title||"لا توجد مهمة مسجلة")+'</b><small>آخر نشاط: '+esc(live.last_activity?new Date(live.last_activity).toLocaleString("ar-EG"):"لا يوجد سجل تشغيل")+'</small></div>';
    hydratePhotos();$("#employeeProfileDialog").showModal();
  }
  async function setWork(ids,on){
    const code=localStorage.getItem("aw_access_code")||"";if(!code||!ids.length)return;
    if(!on&&!confirm("إيقاف "+ids.length+" موظف؟ يُغلق سجل الحضور ويتحول الموظف إلى «معطل» حتى تعيد تشغيله."))return;
    try{
      const r=await fetch(location.origin+"/api/workforce",{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":code},body:JSON.stringify({action:"agent.work.set",companyId:localStorage.getItem("aw_company_id")||"code-empire",agentIds:ids,on})});
      const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||"تعذر التنفيذ");
      const bad=(d.results||[]).filter(x=>!x.ok);alert((on?"تم تشغيل ":"تم إيقاف ")+(d.results.length-bad.length)+" موظف"+(bad.length?" — تعذر "+bad.length+": "+bad.map(x=>x.agentId+" ("+x.error+")").join("، "):""));
      await refresh();
    }catch(err){alert(err.message)}
  }
  const batchApi=async(body)=>{const r=await fetch(location.origin+"/api/workforce",{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":localStorage.getItem("aw_access_code")||""},body:JSON.stringify({companyId:localStorage.getItem("aw_company_id")||"code-empire",...body})});const d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(d.message||d.error||"تعذر التنفيذ"),{code:d.error});return d};
  const stAr={queued:"بانتظار التشغيل",running:"يعمل",review:"بانتظار مراجعتك",completed:"معتمد",blocked:"متعثر",cancelled:"ملغى"};
  async function batchLoad(){
    const box=$("#batchBody");if(!box||!localStorage.getItem("aw_access_code"))return;
    try{const d=await batchApi({action:"work.batch.status"});
      if(!d.batchKey){box.innerHTML='<small>لم تُنشأ دفعة بعد. شغّل الموظفين أولًا (▶ تشغيل الكل) ثم اضغط «إنشاء وتشغيل الدفعة».</small>';return}
      const rows=(d.items||[]).map(t=>'<div class="panel" style="margin:6px 0"><b>'+esc(t.agent_name||t.agent_id)+'</b> — '+esc(t.title)+' <span class="office-state">'+esc(stAr[t.status]||t.status)+'</span><br><small>نموذج: '+esc(t.model||"—")+' • أدلة: '+(t.evidence_count??0)+(t.run_error?' • خطأ: '+esc(t.run_error):'')+'</small>'+(t.answer?'<details><summary>المخرج (مسودة)</summary><pre style="white-space:pre-wrap">'+esc(t.answer)+'</pre></details>':'')+(t.status==="review"?'<br><button class="secondary" data-batch-approve="'+esc(t.id)+'" type="button">اعتماد المخرج بعد مراجعتي</button>':'')+'</div>').join("");
      const ev=(d.events||[]).map(x=>'<li><small>'+esc(new Date(x.created_at).toLocaleString("ar-EG"))+' — '+esc(x.event_type)+' '+esc(x.resource_id||"")+'</small></li>').join("");
      box.innerHTML='<small>الدفعة: '+esc(d.batchKey)+' • '+(d.items||[]).length+' مهمة</small>'+rows+'<details><summary>سجل الأحداث والأخطاء</summary><ul>'+(ev||'<li>لا أحداث</li>')+'</ul></details>';
    }catch(e){box.innerHTML='<small>'+esc(e.message)+'</small>'}
  }
  let batchBusy=false;
  async function batchStart(){
    if(batchBusy)return;batchBusy=true;const box=$("#batchBody");
    try{
      const key="b"+Date.now().toString(36);
      const s=await batchApi({action:"work.batch.start",batchKey:key});
      box.innerHTML='<small>أُنشئت '+s.created.length+' مهمة'+(s.skipped.length?' • تخطي '+s.skipped.length+': '+s.skipped.map(x=>esc(x.agentId)+' ('+esc(x.reason)+')').join("، "):'')+'. جارٍ التشغيل...</small>';
      for(const c of s.created){try{await batchApi({action:"task.run",id:c.taskId})}catch(e){/* يظهر كخطأ في السجل */}await batchLoad()}
    }catch(e){box.innerHTML='<small>'+esc(e.message)+'</small>'}
    batchBusy=false;await batchLoad();
  }
  async function batchApprove(id){
    const ev=prompt("اكتب سبب/دليل مراجعتك للمخرج (12 حرفًا على الأقل):");if(!ev||ev.trim().length<12)return;
    try{await batchApi({action:"task.update",id,status:"completed",verification:{verified:true,evidence:ev.trim().slice(0,500),source:"owner_review",reference:"office-batch"}});}catch(e){alert(e.message)}
    batchLoad();
  }
  document.addEventListener("click",e=>{
    if(e.target.id==="batchStart"){batchStart();return}
    if(e.target.id==="batchRefresh"){batchLoad();return}
    const ba=e.target.closest("[data-batch-approve]");if(ba){batchApprove(ba.dataset.batchApprove);return}
    const tg=e.target.closest("[data-toggle]");if(tg){e.stopPropagation();e.preventDefault();setWork([tg.dataset.toggle],tg.dataset.on==="1");return}
    if(e.target.id==="officeStartAll"||e.target.id==="officeStopAll"){const on=e.target.id==="officeStartAll";setWork(lastSnapshot.filter(p=>!p.personal&&!String(p.id).startsWith("ai-reviewer")&&(on?String(p.status||"").toLowerCase()!=="active":String(p.status||"").toLowerCase()==="active")).map(p=>p.id),on);return}
    const card=e.target.closest("[data-profile]");if(card)showProfile(card.dataset.profile);
    if(e.target.id==="closeEmployeeProfile")$("#employeeProfileDialog").close();
  });
  $("#officeRefresh")?.addEventListener("click",refresh);
  window.addEventListener("storage",e=>{if(["aw_access_code","aw_company_id"].includes(e.key))refresh()});
  window.addEventListener("pageshow",refresh);
  setTimeout(refresh,700);setTimeout(batchLoad,1200);
  setInterval(refresh,15000);
})();