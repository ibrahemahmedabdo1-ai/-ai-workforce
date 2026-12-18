(()=> {
  const KEY="aw_access_code";
  const styles=`
    #aw-pin-screen{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:20px;background:radial-gradient(circle at 20% 10%,#183b4a 0,#0b1220 48%,#070b14 100%);font-family:system-ui,Tahoma,sans-serif;color:#f7fbff}
    #aw-pin-card{width:min(390px,100%);padding:30px 26px;border:1px solid #30465f;border-radius:24px;background:#111c2e;box-shadow:0 24px 80px #0009;text-align:center}
    #aw-pin-card .mark{width:58px;height:58px;margin:0 auto 18px;border-radius:18px;display:grid;place-items:center;background:#173d42;color:#73e1ce;font-size:30px}
    #aw-pin-card h1{font-size:23px;margin:0 0 8px}#aw-pin-card p{font-size:13px;line-height:1.8;color:#a9b9cc;margin:0 0 20px}
    #aw-reviewer-email,#aw-reviewer-password{box-sizing:border-box;width:100%;height:44px;margin-top:10px;border:1px solid #405570;border-radius:11px;background:#0a1424;color:#fff;padding:8px 12px;outline:none}#aw-pin-input{box-sizing:border-box;width:100%;height:54px;border:1px solid #405570;border-radius:13px;background:#0a1424;color:#fff;text-align:center;font-size:26px;letter-spacing:12px;padding:8px 14px;outline:none}
    #aw-pin-input:focus{border-color:#69d8c3;box-shadow:0 0 0 3px #69d8c322}
    #aw-pin-submit{width:100%;height:48px;margin-top:14px;border:0;border-radius:12px;background:#69d8c3;color:#06231e;font-weight:800;font-size:15px;cursor:pointer}
    #aw-pin-submit:disabled{opacity:.55;cursor:wait}#aw-pin-error{min-height:22px;margin-top:12px;color:#ff9c9c;font-size:13px}
  `;
  const style=document.createElement("style");style.textContent=styles;document.head.appendChild(style);
  const screen=document.createElement("div");screen.id="aw-pin-screen";
  screen.innerHTML='<section id="aw-pin-card" dir="rtl"><div class="mark">✳</div><h1>AI Workforce</h1><p>أدخل رمز PIN للمتابعة إلى مساحة العمل.</p><form id="aw-pin-form"><input id="aw-pin-input" type="password" inputmode="numeric" autocomplete="current-password" maxlength="4" pattern="[0-9]{4}" aria-label="رمز PIN" placeholder="••••" required><input id="aw-reviewer-email" type="email" autocomplete="username" placeholder="بريد المراجع (اختياري)"><input id="aw-reviewer-password" type="password" autocomplete="current-password" placeholder="كلمة مرور المراجع (اختياري)"><button id="aw-pin-submit" type="submit">دخول</button><div id="aw-pin-error" role="alert"></div></form></section>';
  document.body.appendChild(screen);
  const input=screen.querySelector("#aw-pin-input"),submit=screen.querySelector("#aw-pin-submit"),error=screen.querySelector("#aw-pin-error"),reviewerEmail=screen.querySelector("#aw-reviewer-email"),reviewerPassword=screen.querySelector("#aw-reviewer-password");
  async function verify(pin){
    const r=await fetch("/api/access",{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":pin},body:"{}"});
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(r.status===401?"رمز PIN غير صحيح.":(d.message||"تعذر التحقق من الرمز؛ حاول مرة أخرى."));
  }
  function loadApp(){
    screen.remove();
    const path=location.pathname.toLowerCase();const files=document.querySelector(".app-shell")?["app.js","office.js","agent.js","hr.js"]:path.endsWith("/team.html")?["team.js"]:path.endsWith("/sara.html")?["sara.js"]:[];
    if(path.endsWith("/sara.html"))files.unshift("image-chat.js");if(files.length&&(document.querySelector(".app-shell")||path.endsWith("/team.html")||path.endsWith("/sara.html")))files.unshift("avatar.js");
    for(const file of files){const s=document.createElement("script");s.src=file+"?v=20261217-photos-1";s.async=false;document.body.appendChild(s);}
  }
  async function unlock(pin){
    if(!/^\d{4}$/.test(pin)){error.textContent="أدخل 4 أرقام.";return;}
    submit.disabled=true;error.textContent="جارٍ التحقق...";
    try{
      await verify(pin);localStorage.setItem(KEY,pin);
      if(reviewerEmail.value.trim()||reviewerPassword.value){
        if(!reviewerEmail.value.trim()||!reviewerPassword.value)throw new Error("أدخل بريد المراجع وكلمة مروره معًا.");
        const r=await fetch("/api/reviewer",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"reviewer.login",email:reviewerEmail.value.trim(),password:reviewerPassword.value})});
        const d=await r.json().catch(()=>({}));
        if(!r.ok)throw new Error(d.message||d.error||"تعذر تسجيل دخول المراجع.");
        localStorage.setItem("aw_reviewer_session",d.sessionToken);localStorage.setItem("aw_reviewer_email",d.reviewer.email);
      }
      loadApp();
    }
    catch(e){error.textContent=e.message;input.value="";input.focus();}
    finally{submit.disabled=false;}
  }
  screen.querySelector("#aw-pin-form").addEventListener("submit",e=>{e.preventDefault();unlock(input.value);});
  (async()=>{const saved=localStorage.getItem(KEY);if(saved)await unlock(saved);else input.focus();})();
})();