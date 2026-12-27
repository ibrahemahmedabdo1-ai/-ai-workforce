import "./helpers/ensure-module-mocks.js";
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { buildTrainingPlan } from "../api/_lib/training.js";

const OWNER="11111111-1111-4111-8111-111111111111";
const REVIEWER="22222222-2222-4222-8222-222222222222";
const ACCESS="owner-preview-pin";
let calls=[],user=null,session=null,allowScope=true;
const fakeSql=async(strings,...values)=>{
  const query=strings.join("?");
  calls.push({query,values});
  if(/SELECT id FROM wf_users WHERE role='owner'/.test(query))return [{id:OWNER}];
  if(/SELECT company_id FROM wf_memberships/.test(query))return [{company_id:"co-a"}];
  if(/SELECT id FROM wf_users WHERE lower\(email\)/.test(query))return [];
  if(/INSERT INTO wf_users/.test(query)){user={id:values[0],email:values[1],password_hash:values[2],role:"support",status:"active"};return [];}
  if(/INSERT INTO wf_roles/.test(query)||/INSERT INTO wf_memberships/.test(query)||/INSERT INTO wf_audit_events/.test(query))return [];
  if(/SELECT id,email,password_hash,role,status FROM wf_users/.test(query))return user?[user]:[];
  if(/SELECT m.company_id,m.membership_role,r.permissions/.test(query))return allowScope?[{company_id:"co-a",membership_role:"support",permissions:["training.review","training.assessment.review"]}]:[];
  if(/INSERT INTO wf_sessions/.test(query)){session={id:values[0],user_id:values[1],token_hash:values[2],expires_at:values[3]};return [];}
  if(/SELECT u.id,u.email,u.role,u.status,s.id session_id/.test(query))return session?[{id:REVIEWER,email:user.email,role:"support",status:"active",session_id:session.id}]:[];
  if(/SELECT m.company_id,r.permissions/.test(query))return allowScope?[{company_id:"co-a",permissions:["training.review","training.assessment.review"]}]:[];
  if(/SELECT a.id,a.name,a.role,a.department,p.profile_json FROM wf_agents a/.test(query)){
    const agent={id:"e1",name:"ليلى",role:"دعم العملاء العربي",department:"الدعم",status:"active"};
    const plan=buildTrainingPlan(agent);
    const rubric={score:100,criteria:["technical_accuracy","procedure","evidence","privacy_safety"].map(id=>({id,score:100}))};
    const reviewer={type:"training_reviewer",userId:REVIEWER,email:"reviewer@example.test"};
    const moduleCompletions=plan.modules.map((m,i)=>({moduleId:m.id,status:"passed",reviewedBy:REVIEWER,reviewedAt:"2026-12-18T00:00:00Z",reviewer,rubric,evidence:{taskId:"t"+i,runId:"r"+i,evidenceCount:1,trainingCaseIds:["CASE-A","CASE-B","CASE-C"]}}));
    return [{...agent,profile_json:{training:{plan,moduleCompletions}}}];
  }
  if(/SELECT a.id,a.name,a.role,a.department,a.status/.test(query))return [{id:"e1",name:"ليلى",role:"دعم العملاء العربي",department:"الدعم",status:"active"}];
  if(/SELECT id FROM wf_agents WHERE id=/.test(query))return [{id:"e1"}];
  if(/SELECT t.id AS task_id/.test(query))return [{task_id:"task-1",title:"تدريب M01",description:"مهمة",run_id:"run-1",finished_at:"2026-12-18T00:00:00Z"}];
  if(/DELETE FROM wf_sessions/.test(query)){session=null;return [];}
  throw new Error("unexpected SQL: "+query);
};
fakeSql.transaction=async()=>{throw new Error("not used");};
mock.module("@neondatabase/serverless",{namedExports:{neon:()=>fakeSql}});
process.env.WORKFORCE_DATABASE_URL="postgres://preview/fake";
process.env.WORKFORCE_ACCESS_CODE=ACCESS;
const {default:handler}=await import("../server/handlers/reviewer.js");
function call(body,{code="",token="",method="POST"}={}){
 const res={statusCode:200,body:null,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(x){this.body=x;return this;},end(){return this;}};
 return Promise.resolve(handler({method,headers:{"x-workforce-access-code":code,cookie:token},body},res)).then(()=>res);
}
test("reviewer account creation is owner-gated, scoped, and stores a scrypt hash",async()=>{
 calls=[];user=null;session=null;
 const denied=await call({action:"reviewer.create",email:"reviewer@example.test",password:"LongStrongPassword#2026",companyIds:["co-a"]});
 assert.equal(denied.statusCode,401);
 const created=await call({action:"reviewer.create",email:"reviewer@example.test",password:"LongStrongPassword#2026",companyIds:["co-a"]},{code:ACCESS});
 assert.equal(created.statusCode,201);assert.equal(created.body.reviewer.role,"training_reviewer");
 assert.match(user.password_hash,/^scrypt-v1\$/);assert.notEqual(user.password_hash,"LongStrongPassword#2026");
 assert.ok(calls.some(x=>/INSERT INTO wf_memberships/.test(x.query)));
});
test("reviewer login issues an opaque hashed 12-hour session",async()=>{
 const r=await call({action:"reviewer.login",email:"reviewer@example.test",password:"LongStrongPassword#2026"});
 assert.equal(r.statusCode,200);const token=decodeURIComponent(r.headers["Set-Cookie"].split(";")[0].split("=")[1]);
 assert.match(token,/^[A-Za-z0-9_-]{40,60}$/);
 assert.equal(session.token_hash,createHash("sha256").update(token).digest("hex"));
 assert.notEqual(session.token_hash,token);assert.match(r.headers["Set-Cookie"],/HttpOnly; Secure; SameSite=Strict/);
 assert.deepEqual(r.body.reviewer.companyIds,["co-a"]);
});
test("invalid password is rejected without creating a session",async()=>{
 const before=session;
 const r=await call({action:"reviewer.login",email:"reviewer@example.test",password:"wrong-password"});
 assert.equal(r.statusCode,401);assert.equal(session,before);
});
test("reviewer cannot act outside the explicitly granted company scope",async()=>{
 allowScope=false;
 const r=await call({action:"reviewer.me",companyId:"co-b"},{token:"aw_reviewer_session="+"a".repeat(43)});
 assert.equal(r.statusCode,403);assert.equal(r.body.error,"REVIEWER_COMPANY_SCOPE_DENIED");
 allowScope=true;
});

test("reviewer portal reads are company-scoped and final approval requires a different reviewer",async()=>{
  const loginResult=await call({action:"reviewer.login",email:"reviewer@example.test",password:"LongStrongPassword#2026"});
  const cookie=loginResult.headers["Set-Cookie"].split(";")[0];
  const overview=await call({action:"reviewer.overview",companyId:"co-a"},{token:cookie});
  assert.equal(overview.statusCode,200);assert.equal(overview.body.employees[0].id,"e1");
  const snap=await call({action:"training.snapshot",companyId:"co-a",agentId:"e1"},{token:cookie});
  assert.equal(snap.statusCode,200);assert.ok(snap.body.plan.modules.length>0);
  const candidates=await call({action:"training.evidence.candidates",companyId:"co-a",agentId:"e1"},{token:cookie});
  assert.equal(candidates.statusCode,200);assert.equal(candidates.body.candidates[0].run_id,"run-1");
  const final=await call({action:"training.assessment.review",companyId:"co-a",agentId:"e1",results:[]},{token:cookie});
  assert.equal(final.statusCode,403);assert.equal(final.body.error,"FINAL_REVIEWER_MUST_BE_INDEPENDENT");
  assert.equal(calls.filter(x=>/UPDATE wf_agent_profiles/.test(x.query)).length,0);
});
