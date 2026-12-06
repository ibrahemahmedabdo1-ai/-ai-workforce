(()=>{"use strict";
const $=s=>document.querySelector(s);
const world=$("#saraWorld"),stage=$("#saraStage"),caption=$("#worldCaption"),greeting=$("#worldGreeting");
if(!world)return;
const rooms={
 office:{title:"أهلاً بيك.. نورت مكتبي",caption:"أنا في مكتبي ومستعدة نرتب الشغل ونتابع كل حاجة.",status:"سارة في مكتبها",stage:"مساحتك الشخصية • المكتب"},
 bedroom:{title:"أهلاً بيك في مساحتي الخاصة",caption:"دي مساحة هادية للراحة والكلام الودي بعيد عن ضغط الشغل.",status:"سارة في غرفتها",stage:"المساحة الخاصة"},
 team:{title:"يلا نتابع فريق الموظفين",caption:"هنا مساحة متابعة الفريق والاجتماعات والمهام اليومية.",status:"سارة في مكتب الموظفين",stage:"مكتب الموظفين"}
};
function moveRoom(name){
 const room=rooms[name];if(!room)return;
 world.dataset.room=name;\n world.classList.remove("room-moving");void world.offsetWidth;world.classList.add("room-moving");
 if(greeting)greeting.textContent=room.title;
 if(caption)caption.textContent=room.caption;
 document.querySelectorAll("[data-room]").forEach(b=>b.classList.toggle("active",b.dataset.room===name));
 const status=$("#stageStatus");if(status)status.textContent=room.status;
 const stageCaption=$("#stageCaption");if(stageCaption)stageCaption.textContent=room.stage;
 try{localStorage.setItem("sara_active_room",name)}catch{}
 const avatar=$("#saraAvatar");
 if(avatar){avatar.cameraOrbit=name==="team"?"-8deg 75deg 3.2m":name==="bedroom"?"8deg 75deg 3.2m":"0deg 75deg 3.2m"}
 if(stage){stage.dataset.state="thinking";setTimeout(()=>{if(stage.dataset.state==="thinking")stage.dataset.state="idle"},850)}
}
document.querySelectorAll("[data-room]").forEach(button=>button.addEventListener("click",()=>moveRoom(button.dataset.room)));
const form=$("#chatForm"),input=$("#chatInput");
if(form&&input){
 form.addEventListener("submit",()=>{
  const message=input.value.trim().toLowerCase();
  if(/(?:روح|روحي|تعال|تعالي|انقل|نروح|اذهب).*(?:مكتب الموظفين|مكتب الفريق|الفريق|الموظفين)/.test(message)||/(?:مكتب الموظفين|مكتب الفريق)/.test(message))moveRoom("team");
  else if(/(?:روح|روحي|تعال|تعالي|انقل|نروح|اذهب).*(?:غرفة النوم|اوضة النوم|الأوضة|الغرفة)/.test(message)||/(?:غرفة النوم|اوضة النوم)/.test(message))moveRoom("bedroom");
  else if(/(?:روح|روحي|تعال|تعالي|انقل|نروح|اذهب).*(?:المكتب|مكتبك|مكتبي)/.test(message)||/(?:روحي المكتب|تعالي المكتب|مكتبك يا سارة)/.test(message))moveRoom("office");
 },true);
}
const saved=(()=>{try{return localStorage.getItem("sara_active_room")}catch{return null}})();
moveRoom(rooms[saved]?saved:"office");
const sourceCaption=$("#stageCaption");if(sourceCaption&&caption){new MutationObserver(()=>{const value=sourceCaption.textContent.trim();if(value&&value!==rooms[world.dataset.room]?.stage)caption.textContent=value}).observe(sourceCaption,{childList:true,characterData:true,subtree:true})}\nwindow.SaraWorld={go:moveRoom,current:()=>world.dataset.room};
})();