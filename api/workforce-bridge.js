import { neon } from "@neondatabase/serverless";
import { signBridgeDecision, signBridgeList, verifyTotp } from "./_lib/bridge-security.js";

const send=(res,status,body)=>res.status(status).json(body);
const audit=async(sql,company,actor,event,id,details={})=>sql`INSERT INTO wf_audit_events(company_id,actor_id,actor_type,event_type,resource_type,resource_id,details) VALUES(${company},${actor},'owner',${event},'workforce_bridge',${id},${JSON.stringify(details)}::jsonb)`;
function headers(res){res.setHeader("Cache-Control","no-store");res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");res.setHeader("Access-Control-Allow-Headers","Content-Type, X-Workforce-Access-Code");}
export default async function handler(req,res){
 headers(res);
 if(req.method==="OPTIONS")return res.status(204).end();
 if(req.method!=="POST")return send(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 const access=String(req.headers["x-workforce-access-code"]||"");
 if(!process.env.WORKFORCE_ACCESS_CODE||access!==process.env.WORKFORCE_ACCESS_CODE)return send(res,401,{ok:false,error:"UNAUTHORIZED"});
 const secret=process.env.WORKFORCE_BRIDGE_SECRET,ownerId=process.env.WORKFORCE_OWNER_USER_ID;
 const base=String(process.env.OTPPROVIDER_API_BASE_URL||"").replace(/\/+$/,"");
 if(!secret||!ownerId||!process.env.WORKFORCE_OWNER_TOTP_SECRET||!base||!process.env.WORKFORCE_DATABASE_URL)
   return send(res,503,{ok:false,error:"BRIDGE_NOT_CONFIGURED",message:"يلزم إعداد هوية المالك وعامل التحقق وسر الربط وعنوان API على الخادم."});
 const sql=neon(process.env.WORKFORCE_DATABASE_URL),b=req.body||{};
 try{
   const owners=await sql`SELECT id FROM wf_users WHERE id=${ownerId} AND role='owner' AND status='active' LIMIT 2`;
   if(owners.length!==1)return send(res,403,{ok:false,error:"OWNER_IDENTITY_MISMATCH"});
   const memberships=await sql`SELECT c.id FROM wf_companies c JOIN wf_memberships m ON m.company_id=c.id AND m.user_id=${ownerId} AND m.status='active' AND m.membership_role='owner' WHERE c.id='code-empire' AND c.status='active' AND EXISTS (SELECT 1 FROM wf_projects p WHERE p.id='proj-otpprovider' AND p.company_id=c.id AND p.status='active') LIMIT 1`;
   if(!memberships.length)return send(res,403,{ok:false,error:"OWNER_COMPANY_MEMBERSHIP_REQUIRED"});
   if(b.action==="list"){
     const timestamp=String(Date.now()),signature=signBridgeList(secret,timestamp);
     const response=await fetch(base+"/v1/internal/workforce-bridge/requests",{method:"GET",headers:{"X-Bridge-Timestamp":timestamp,"X-Bridge-Signature":signature},cache:"no-store"});
     const data=await response.json().catch(()=>({}));
     if(!response.ok)return send(res,response.status,{ok:false,error:"OTP_PROVIDER_LIST_FAILED"});
     return send(res,200,{ok:true,requests:Array.isArray(data.requests)?data.requests:[]});
   }
   if(b.action==="decision"){
     const id=String(b.id||""),decision=String(b.decision||""),totp=String(b.totp||"");
     if(!/^[0-9a-f-]{36}$/i.test(id)||!["approve","reject"].includes(decision))return send(res,400,{ok:false,error:"INVALID_DECISION"});
     if(!verifyTotp(process.env.WORKFORCE_OWNER_TOTP_SECRET,totp))return send(res,401,{ok:false,error:"OWNER_STEP_UP_REQUIRED",message:"رمز المصادقة الثنائية للمالك غير صحيح أو انتهت صلاحيته."});
     const timestamp=String(Date.now()),signature=signBridgeDecision(secret,id,decision,ownerId,timestamp);
     const response=await fetch(base+"/v1/internal/workforce-bridge/"+encodeURIComponent(id)+"/decision",{method:"POST",headers:{"Content-Type":"application/json","X-Bridge-Timestamp":timestamp,"X-Bridge-Signature":signature},body:JSON.stringify({decision,actorRef:ownerId}),cache:"no-store"});
     const data=await response.json().catch(()=>({}));
     if(!response.ok)return send(res,response.status,{ok:false,error:"OTP_PROVIDER_DECISION_FAILED",details:data.error||"callback_rejected"});
     await audit(sql,"code-empire",ownerId,"workforce_bridge.owner_decision",id,{decision,actorRef:ownerId,requestId:id,decidedAt:new Date().toISOString(),credentialIssued:false,readAccessEnabled:false});
     return send(res,200,{ok:true,decision:data.workforceOwnerStatus||decision,requestId:id,actorRef:ownerId,credentialIssued:false,readAccessEnabled:false});
   }
   return send(res,400,{ok:false,error:"UNKNOWN_ACTION"});
 }catch(error){
   return send(res,500,{ok:false,error:"BRIDGE_OPERATION_FAILED",message:"تعذر إكمال عملية الربط؛ لم يتم إصدار صلاحية قراءة."});
 }
}
