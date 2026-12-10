(()=>{
const $=s=>document.querySelector(s);
const state={code:localStorage.getItem("aw_access_code")||"",data:{messages:[],memory:[]},busy:false};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const toast=t=>{const e=$("#toast");e.textContent=t;e.classList.add("show");setTimeout(()=>e.classList.remove("show"),2600)};
const date=v=>v?new Date(v).toLocaleString("ar-EG",{dateStyle:"medium",timeStyle:"short"}):"";
const INSTR="تعليمات داليا";
async function api(action,payload={}){
  const r=await fetch(location.origin+"/api/dalia",{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":state.code},body:JSON.stringify({action,...payload})});
  let d=null;try{d=await r.json()}catch{}
  if(!r.ok||!d||d.ok===false)throw new Error((d&&(d.message||d.error))||"تعذر الاتصال");
  return d;
}
function addBubble(text,who,offer){
  const e=document.createElement("div");e.className="bubble "+who;e.textContent=text;
  if(who==="sara"&&offer){
    const w=document.createElement("div");w.className="mem-offer";
    const t=document.createElement("span");t.textContent="تحب أحفظ ده؟ ("+offer.category+"): "+offer.content;
    const b=document.createElement("button");b.type="button";b.className="soft";b.textContent="احفظ";
    b.onclick=async()=>{b.disabled=true;try{await api("memory.add",offer);b.textContent="تم الحفظ";await refresh()}catch(err){b.disabled=false;toast(err.message)}};
    w.append(t,b);e.append(w);
  }
  $("#messages").append(e);$("#messages").scrollTop=$("#messages").scrollHeight;return e;
}
function showMemory(){
  const m=state.data.memory||[];
  $("#memories").innerHTML=m.length?m.map(x=>'<div class="item"><div><b>'+esc(x.category)+'</b><small>'+esc(x.content)+'</small></div><span class="pill">'+esc(date(x.created_at))+'</span></div>').join(""):'<p class="fine">لسه مفيش حاجة محفوظة عند داليا.</p>';
}
async function refresh(){
  const d=await api("bootstrap");state.data=d;showMemory();
  if(d.messages?.length){$("#messages").innerHTML="";d.messages.forEach(m=>addBubble(m.content,m.role==="user"?"user":"sara"))}
}
function modal(title,fields,onSave){
  $("#editorTitle").textContent=title;$("#editorFields").innerHTML=fields;$("#editor").showModal();
  $("#cancelEdit").onclick=()=>$("#editor").close();
  $("#editorForm").onsubmit=async e=>{e.preventDefault();try{await onSave(new FormData($("#editorForm")));$("#editor").close();await refresh();toast("اتحفظ عند داليا")}catch(err){toast(err.message)}};
}
$("#newMemory").onclick=()=>modal("إضافة لذاكرة داليا",'<div class="field"><label>النوع</label><select name="category"><option>تفضيل</option><option>معلومة شخصية</option><option>هدف</option><option>روتين</option><option>ملاحظة</option><option>'+INSTR+'</option></select></div><div class="field"><label>النص</label><textarea name="content" required maxlength="2000"></textarea></div>',f=>api("memory.add",{category:f.get("category"),content:f.get("content")}));
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));document.querySelectorAll(".pane").forEach(x=>x.classList.toggle("active",x.id==="pane-"+b.dataset.tab))});
$("#lockNow").onclick=()=>{localStorage.removeItem("aw_access_code");location.reload()};
$("#todayLabel").textContent=new Date().toLocaleDateString("ar-EG",{dateStyle:"full"});
$("#voiceInput").onclick=()=>{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR)return toast("الإملاء الصوتي مش مدعوم في المتصفح ده");const rec=new SR();rec.lang="ar-EG";rec.interimResults=false;rec.onresult=e=>{$("#chatInput").value=e.results[0][0].transcript;$("#chatForm").requestSubmit()};rec.onerror=()=>toast("ماقدرتش أسمعك؛ اتأكد من إذن الميكروفون");rec.start()};
$("#voiceOutput").onclick=()=>{const last=[...document.querySelectorAll(".bubble.sara")].pop();if(!last)return toast("مفيش رد أسمعه");if(!("speechSynthesis"in window))return toast("النطق الصوتي مش مدعوم");speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(last.firstChild?last.firstChild.textContent:last.textContent);u.lang="ar-EG";u.rate=1;speechSynthesis.speak(u)};
$("#chatForm").addEventListener("submit",async e=>{
  e.preventDefault();if(state.busy)return;
  const message=$("#chatInput").value.trim();if(!message)return;
  state.busy=true;const pendingBubble=addBubble(message,"user");$("#chatInput").value="";$("#send").disabled=true;
  try{const d=await api("chat",{message});addBubble(d.answer,"sara",d.memoryProposal);if(window.AWImageChat?.isImageRequest(message))await window.AWImageChat.generate(message,"داليا").catch(err=>toast(err.message))}
  catch(err){pendingBubble.remove();$("#chatInput").value=message;addBubble("تعذر الرد الآن، لكن رسالتك ما زالت محفوظة في مربع الكتابة. اضغط إرسال لإعادة المحاولة.","sara")}
  finally{state.busy=false;$("#send").disabled=false}
});
$("#chatInput").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();$("#chatForm").requestSubmit()}});
$("#exportDalia").onclick=()=>{const b=new Blob([JSON.stringify(state.data,null,2)],{type:"application/json"}),u=URL.createObjectURL(b),a=document.createElement("a");a.href=u;a.download="dalia-data.json";a.click();URL.revokeObjectURL(u)};
(async()=>{if(!state.code){toast("افتح رمز الدخول من شاشة المنصة الأول.");return}await refresh().catch(e=>toast(e.message))})();
})();
