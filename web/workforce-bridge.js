(()=>{
 const $=s=>document.querySelector(s),root=$("#bridgeRequests");
 if(!root)return;
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const labels={pending:"بانتظار قرار مالك AI Workforce",approved:"تم اعتماد AI Workforce",rejected:"مرفوض",revoked:"ملغي",expired:"منتهي"};
 async function call(payload){
   const pin=localStorage.getItem("aw_access_code")||"";
   const r=await fetch("/api/workforce-bridge",{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":pin},body:JSON.stringify(payload),cache:"no-store"});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(d.message||d.error||"تعذر الاتصال ببوابة الربط");
   return d;
 }
 function render(rows){
   $("#bridgePendingCount").textContent=rows.filter(x=>x.status==="pending"&&x.workforce_owner_status==="pending").length;
   if(!rows.length){root.innerHTML='<div class="panel empty">لا توجد طلبات ربط معلقة.</div>';return;}
   root.innerHTML=rows.map(x=>{
     const pending=x.status==="pending"&&x.workforce_owner_status==="pending";
     return '<article class="bridge-card"><header><b>طلب قراءة تجميعية فقط</b><span class="bridge-state '+esc(x.status)+'">'+esc(labels[x.status]||x.status)+'</span></header>'+
       '<div class="bridge-meta"><div>معرّف الطلب<br><code>'+esc(x.id)+'</code></div><div>النطاق<br><b>'+esc(x.scope)+'</b></div><div>تاريخ الطلب<br>'+esc(x.created_at?new Date(x.created_at).toLocaleString("ar-EG"):"—")+'</div><div>انتهاء الطلب<br>'+esc(x.expires_at?new Date(x.expires_at).toLocaleString("ar-EG"):"—")+'</div></div>'+
       (pending?'<div class="bridge-actions"><button class="primary" data-bridge-decision="approve" data-id="'+esc(x.id)+'">اعتماد</button><button class="secondary" data-bridge-decision="reject" data-id="'+esc(x.id)+'">رفض</button></div>':'<small class="muted">قرار Workforce: '+esc(x.workforce_owner_status||"—")+'</small>')+
       '<p class="muted">لا يتم إصدار بيانات دخول أو فتح صلاحية قراءة عند هذا القرار.</p></article>';
   }).join("");
 }
 async function load(){
   const status=$("#bridgeStatus"),btn=$("#bridgeRefresh");
   if(btn)btn.disabled=true;
   status.textContent="جارٍ تحميل الطلبات بأمان...";
   try{const d=await call({action:"list"});render(d.requests||[]);status.textContent="تم تحميل الطلبات. الاعتماد يتطلب رمز المصادقة الثنائية للمالك.";}
   catch(e){status.textContent=e.message;root.innerHTML='<div class="panel empty">تعذر تحميل الطلبات. تحقق من إعدادات الخادم.</div>';}
   finally{if(btn)btn.disabled=false;}
 }
 $("#bridgeRefresh")?.addEventListener("click",load);
 document.addEventListener("click",async e=>{
   const btn=e.target.closest("[data-bridge-decision]");if(!btn)return;
   const decision=btn.dataset.bridgeDecision;
   const totp=window.prompt("أدخل رمز المصادقة الثنائية الحالي للمالك (6 أرقام) لتأكيد "+(decision==="approve"?"الاعتماد":"الرفض")+".");
   if(totp===null)return;
   if(!/^\d{6}$/.test(totp)){window.alert("يجب إدخال رمز مكوّن من 6 أرقام.");return;}
   btn.disabled=true;
   try{
     const d=await call({action:"decision",id:btn.dataset.id,decision,totp});
     $("#bridgeStatus").textContent="تم تسجيل القرار "+(decision==="approve"?"بنجاح":"بالرفض")+" للطلب "+d.requestId+". لم تُمنح صلاحية قراءة.";
     await load();
   }catch(err){window.alert(err.message);btn.disabled=false;}
 });
 document.addEventListener("click",e=>{const nav=e.target.closest('[data-view="workforce-bridge"]');if(nav)void load();});
})();