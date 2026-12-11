import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
const stage=document.querySelector("#stage"), log=document.querySelector("#log"), title=document.querySelector("#roomTitle");
const scene=new THREE.Scene();scene.background=new THREE.Color("#b7a49a");scene.fog=new THREE.Fog("#b7a49a",12,25);
const camera=new THREE.PerspectiveCamera(42,1,.1,100);camera.position.set(0,4.2,9.5);camera.lookAt(0,1.2,0);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;stage.replaceChildren(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffeadb,0x62545a,2));const key=new THREE.DirectionalLight(0xffe4c9,3);key.position.set(-4,8,5);key.castShadow=true;scene.add(key);
const mat=(color,roughness=.8)=>new THREE.MeshStandardMaterial({color,roughness});
const floorMat=mat("#9b8278"),wallMat=mat("#d5c5b9"),wood=mat("#76594d"),fabric=mat("#d9c9bd"),dark=mat("#55434a");
function cube(parent,w,h,d,m,x,y,z){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o}
const room=new THREE.Group();scene.add(room);cube(room,12,.18,10,floorMat,0,-.12,0);cube(room,12,5,.16,wallMat,0,2.35,-4.9);cube(room,.16,5,10,wallMat,-5.9,2.35,0);cube(room,.16,5,10,wallMat,5.9,2.35,0);
for(let x=-3.8;x<=3.8;x+=.95)cube(room,.055,3.3,.08,mat("#8c7068"),x,3,-4.78);
cube(room,8,.08,.08,mat("#f2dfca"),0,4.1,-4.78);
const bed=new THREE.Group();room.add(bed);cube(bed,4.1,.35,2.8,wood,0,.38,-1.4);cube(bed,4,.32,2.7,fabric,0,.7,-1.4);cube(bed,4.2,1.4,.22,dark,0,1.05,-2.85);cube(bed,1.35,.22,.75,mat("#eee4d9"),-1.1,1.05,-2.15);cube(bed,1.35,.22,.75,mat("#eee4d9"),1.1,1.05,-2.15);
for(const x of [-2.8,2.8]){cube(room,.9,.65,.8,wood,x,.32,-1.6);const lamp=new THREE.PointLight(0xffcda0,1.1,4);lamp.position.set(x,1.25,-1.5);room.add(lamp);cube(room,.32,.55,.32,mat("#e5c9a8"),x,.9,-1.6)}
// Temporary clothed stylized mannequins: replace with licensed rigged character GLB assets in the photoreal asset phase.
function character(name,skin,hair,clothes,x){const root=new THREE.Group();root.position.set(x,0,1.1);scene.add(root);const skinM=mat(skin),hairM=mat(hair),clothM=mat(clothes);const sphere=(m,sx,sy,sz,y,z=0)=>{const o=new THREE.Mesh(new THREE.SphereGeometry(1,24,18),m);o.scale.set(sx,sy,sz);o.position.set(0,y,z);o.castShadow=true;root.add(o);return o};const torso=sphere(clothM,.48,.72,.28,1.45);const head=sphere(skinM,.29,.36,.27,2.48);sphere(hairM,.3,.22,.29,2.7,-.02);const armL=sphere(clothM,.14,.48,.15,1.48);armL.position.x=-.53;const armR=sphere(clothM,.14,.48,.15,1.48);armR.position.x=.53;const legL=sphere(dark,.18,.55,.2,.55);legL.position.x=-.2;const legR=sphere(dark,.18,.55,.2,.55);legR.position.x=.2;const group={name,root,head,torso,armL,armR,legL,legR,mode:"stand",baseX:x};return group}
const sara=character("سارة","#e2bda5","#b78c54","#e8ded5",-1.35),dalia=character("داليا","#c88f70","#51372e","#c8b4a3",1.35);const actors={sara,dalia};
let roomMode="shared";function note(t){const p=document.createElement("p");p.textContent=t;log.append(p);log.scrollTop=log.scrollHeight}
function setRoom(mode){roomMode=mode;title.textContent=mode==="shared"?"الغرفة المشتركة":mode==="sara"?"غرفة سارة":"غرفة داليا";sara.root.visible=mode!=="dalia";dalia.root.visible=mode!=="sara";sara.root.position.x=mode==="sara"?0:-1.35;dalia.root.position.x=mode==="dalia"?0:1.35;note("تم الانتقال إلى "+title.textContent)}
document.querySelectorAll("[data-room]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-room]").forEach(x=>x.classList.toggle("active",x===b));setRoom(b.dataset.room)});
function summon(who){if(roomMode!=="shared")setRoom("shared");actors[who].root.visible=true;note("تم استدعاء "+actors[who].name+" إلى الغرفة المشتركة")}
document.querySelector("#summonSara").onclick=()=>summon("sara");document.querySelector("#summonDalia").onclick=()=>summon("dalia");document.querySelector("#summonBoth").onclick=()=>{setRoom("shared");sara.root.visible=dalia.root.visible=true;note("سارة وداليا موجودتان معك الآن")};
function animateAction(text){const t=text.trim().toLowerCase();let who=t.includes("داليا")?"dalia":t.includes("سارة")?"sara":null;const targets=who?[actors[who]]:[sara,dalia];let action=null;if(/اقعد|اجلس|اقعدي|اجلسي/.test(t))action="sit";else if(/قفي|يقف|يقفوا|قوم|قومي|يقوموا/.test(t))action="stand";else if(/لوح|سلمي|سلموا|باي/.test(t))action="wave";else if(/ابتسم|ابتسمي|يبتسموا/.test(t))action="smile";else if(/تعال|تعالي|قرب|اقترب/.test(t))action="come";else if(/لف|التفت|بصي|انظري/.test(t))action="turn";if(!action)return false;for(const a of targets){a.mode=action;if(action==="come")a.root.position.x=0;if(action==="sit")a.root.position.y=-.35;else a.root.position.y=0;if(action==="turn")a.root.rotation.y=Math.PI*.8;if(action==="wave")a.armR.rotation.z=-1.25;if(action==="smile")a.head.rotation.z=.08}note("تم تنفيذ حركة "+action+" لـ "+targets.map(a=>a.name).join(" و "));return true}
document.querySelectorAll("[data-outfit]").forEach(b=>b.onclick=()=>{const who=document.querySelector("#wardrobeCharacter").value;const colors={home:"#e7d8ca",casual:"#9aafbd",formal:"#554b5c"};actors[who].root.children.forEach(o=>{if(o.material?.color?.getHexString()&&o!==actors[who].head){if(o.geometry?.type==="SphereGeometry"&&o.position.y>1.1&&o.position.y<2)o.material=mat(colors[b.dataset.outfit])}});note("تم تغيير الإطلالة التجريبية لـ "+actors[who].name)});
document.querySelector("#commandForm").onsubmit=async e=>{e.preventDefault();const input=document.querySelector("#command"),v=input.value.trim();if(!v)return;input.value="";note("أنت: "+v);if(animateAction(v))return;if(/استدع|هات/.test(v)&&/سارة/.test(v)){summon("sara");return}if(/استدع|هات/.test(v)&&/داليا/.test(v)){summon("dalia");return}if(/استدع|هات/.test(v)&&/الاتنين|الاثنين|سارة.*داليا|داليا.*سارة/.test(v)){document.querySelector("#summonBoth").click();return}note("ده مش أمر حركة مدعوم حاليًا. الأوامر المتاحة: اقعدي، قفي، لوّحي، ابتسمي، تعالي، التفتي، واستدعاء سارة أو داليا. المحادثة الذكية غير موصولة بعد في هذه النسخة.")};
document.querySelector("#lock").onclick=()=>{location.href="/index.html"};
function resize(){const w=stage.clientWidth,h=stage.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false)}new ResizeObserver(resize).observe(stage);resize();
const clock=new THREE.Clock();function loop(){const t=clock.getElapsedTime();for(const a of [sara,dalia]){const targetY=a.mode==="sit"?-.28:0;a.root.position.y+=(targetY-a.root.position.y)*.12;if(a.mode==="wave")a.armR.rotation.z=-1.15+Math.sin(t*5)*.18;else a.armR.rotation.z+=(0-a.armR.rotation.z)*.12;if(a.mode==="walk"){a.root.position.x+=(a.walkTarget-a.root.position.x)*.045;if(Math.abs(a.walkTarget-a.root.position.x)<.025)a.mode="stand"}if(a.mode==="smile")a.head.rotation.z=Math.sin(t*2)*.035;if(a.mode==="turn")a.root.rotation.y+=(a.turnTarget-a.root.rotation.y)*.08}renderer.render(scene,camera);requestAnimationFrame(loop)}loop();

// Connect natural conversation to the existing protected group-chat endpoint.
// Motion commands are allow-listed locally; no arbitrary text is executed as code.
const commandForm=document.querySelector("#commandForm");
commandForm.onsubmit=async e=>{e.preventDefault();const input=document.querySelector("#command"),message=input.value.trim();if(!message)return;input.value="";note("أنت: "+message);
 const lower=message.toLowerCase();
 const target=lower.includes("داليا")?"dalia":lower.includes("سارة")?"sara":null;
 const people=target?[actors[target]]:[sara,dalia];
 let action=null;
 if(/اقعد|اجلس|اقعدي|اجلسي|sit/.test(lower))action="sit";
 else if(/قفي|يقف|يقفوا|قوم|قومي|يقوموا|stand/.test(lower))action="stand";
 else if(/لوح|سلمي|سلموا|باي|wave/.test(lower))action="wave";
 else if(/ابتسم|ابتسمي|يبتسموا|smile/.test(lower))action="smile";
 else if(/تعال|تعالي|قرب|اقترب|come/.test(lower))action="come";
 else if(/لف|التفت|بصي|انظري|turn/.test(lower))action="turn";
 if(action){for(const a of people){a.mode=action;if(action==="come"){a.walkTarget=0;a.mode="walk"}if(action==="turn"){a.turnTarget=Math.PI*.8}if(action==="stand")a.root.position.y=0}note("تم تنفيذ حركة "+action+" لـ "+people.map(a=>a.name).join(" و "));return}
 if(/استدع|هات/.test(lower)&&/سارة/.test(lower)){summon("sara");return}
 if(/استدع|هات/.test(lower)&&/داليا/.test(lower)){summon("dalia");return}
 if(/استدع|هات/.test(lower)&&/الاتنين|الاثنين|سارة.*داليا|داليا.*سارة/.test(lower)){document.querySelector("#summonBoth").click();return}
 const accessCode=localStorage.getItem("aw_access_code")||"";
 if(!accessCode){note("افتح المنصة وسجّل الدخول أولًا حتى أقدر أوصل المحادثة الذكية بأمان.");return}
 const submit=commandForm.querySelector("button");submit.disabled=true;submit.textContent="جارٍ الرد…";
 try{const response=await fetch("/api/trio",{method:"POST",headers:{"Content-Type":"application/json","X-Workforce-Access-Code":accessCode},body:JSON.stringify({action:"chat",message:"نحن داخل العالم الافتراضي ثلاثي الأبعاد. أجيبي المستخدم كمحادثة طبيعية بين سارة وداليا. إذا طلب حركة في المشهد، اذكري بوضوح الشخصية والحركة المطلوبة، ولا تدّعي تنفيذ حركة لم ينفذها النظام.\n"+message})});const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.message||data.error||"تعذر الاتصال بالمحادثة");note("سارة: "+data.sara);note("داليا: "+data.dalia);if(/سارة.*(اقعد|اجلس|قفي|قومي|لوح|تعالي|التفت)|داليا.*(اقعد|اجلس|قفي|قومي|لوح|تعالي|التفت)/.test(message)){note("ملاحظة: اكتبي أمر الحركة مباشرة مثل «سارة اقعدي» لتنفيذه داخل المشهد.")}}catch(err){note("تعذر الحصول على رد: "+err.message)}finally{submit.disabled=false;submit.textContent="إرسال"}
};

