import { createHash,createHmac,timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";

const json=(res,status,body)=>res.status(status).json(body);
function sign(secret,parts){return createHmac("sha256",secret).update(parts.join(".")).digest("hex");}
function validCode(supplied,expected){
 if(!supplied||!expected||supplied.length!==expected.length)return false;
 return timingSafeEqual(createHash("sha256").update(supplied).digest(),createHash("sha256").update(expected).digest());
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method==="OPTIONS")return res.status(204).end();
 if(req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 const expected=String(process.env.WORKFORCE_ACCESS_CODE||""),supplied=String(req.headers["x-workforce-access-code"]||"");
 if(!validCode(supplied,expected))return json(res,401,{ok:false,error:"UNAUTHORIZED"});
 if(!process.env.WORKFORCE_DATABASE_URL)return json(res,503,{ok:false,error:"DATABASE_NOT_CONFIGURED"});
 const secret=String(process.env.WORKFORCE_BRIDGE_SECRET||"");
 const base=String(process.env.OTPPROVIDER_INTERNAL_URL||"").replace(/\/$/,"");
 if(!secret||!base)return json(res,503,{ok:false,error:"BRIDGE_NOT_CONFIGURED",message:"يلزم ضبط عنوان API الداخلي وسر الربط في إعدادات الخادم."});
 const sql=neon(process.env.WORKFORCE_DATABASE_URL),b=req.body||{};
 try{
  const owners=await sql`SELECT id FROM wf_users WHERE role='owner' AND status='active' ORDER BY created_at ASC LIMIT 2`;
  if(owners.length!==1)return json(res,503,{ok:false,error:"OWNER_MAPPING_INVALID"});
  const ownerId=String(owners[0].id);
  const company=String(b.companyId||"code-empire");
  const membership=await sql`SELECT 1 FROM wf_memberships WHERE user_id=${ownerId} AND company_id=${company} AND status='active' AND membership_role='owner' LIMIT 1`;
  if(!membership.length)return json(res,403,{ok:false,error:"OWNER_COMPANY_ACCESS_DENIED"});
  const timestamp=String(Math.floor(Date.now()/1000));
  if(b.action==="list"){
   const signature=sign(secret,["GET","requests",timestamp]);
   const upstream=await fetch(base+"/v1/internal/workforce-bridge/requests",{method:"GET",headers:{"x-bridge-timestamp":timestamp,"x-bridge-signature":signature},signal:AbortSignal.timeout(10000)});
   if(!upstream.ok)return json(res,upstream.status===401?503:502,{ok:false,error:"UPSTREAM_REJECTED"});
   const data=await upstream.json();
   return json(res,200,{ok:true,owner:{id:ownerId},requests:Array.isArray(data.requests)?data.requests:[]});
  }
  if(b.action==="decision"){
   const id=String(b.requestId||""),decision=String(b.decision||"");
   if(!/^[0-9a-f-]{36}$/i.test(id)||!["approve","reject"].includes(decision))return json(res,400,{ok:false,error:"INVALID_DECISION"});
   const signature=sign(secret,[id,decision,ownerId,timestamp]);
   const upstream=await fetch(base+"/v1/internal/workforce-bridge/"+id+"/decision",{method:"POST",headers:{"Content-Type":"application/json","x-bridge-timestamp":timestamp,"x-bridge-signature":signature},body:JSON.stringify({decision,actorRef:ownerId}),signal:AbortSignal.timeout(10000)});
   const data=await upstream.json().catch(()=>({}));
   if(!upstream.ok)return json(res,upstream.status===409?409:502,{ok:false,error:data.error||"UPSTREAM_REJECTED"});
   await sql`INSERT INTO wf_audit_events(company_id,actor_id,actor_type,event_type,resource_type,resource_id,details) VALUES(${company},${ownerId},'owner',${"otp_provider_bridge."+decision},'otp_provider_bridge',${id},${JSON.stringify({ownerRef:ownerId,decision,scope:"aggregate_status_read",credentialIssued:false})}::jsonb)`;
   return json(res,200,{ok:true,owner:{id:ownerId},decision:data});
  }
  return json(res,400,{ok:false,error:"UNKNOWN_ACTION"});
 }catch(error){
  console.error("Workforce bridge handler failed",error?.name||"Error");
  return json(res,502,{ok:false,error:"BRIDGE_UPSTREAM_UNAVAILABLE"});
 }
}
