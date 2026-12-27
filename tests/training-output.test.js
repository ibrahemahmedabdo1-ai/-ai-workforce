import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTrainingOutput, buildTrainingEvidenceCandidates } from "../api/_lib/training-output.js";

const sources=[{filename:"OTPProvider_Playbook.md",content:"The customer must receive a verified delivery receipt before the request is marked delivered. Accepted status alone does not prove delivery."}];
const quote="The customer must receive a verified delivery receipt before the request is marked delivered.";
test("training output accepts exact source-backed quotes only",()=>{
 const raw=JSON.stringify({answer:"A verified receipt is required before delivery can be confirmed. Accepted alone is insufficient, so the request must remain unconfirmed until the receipt is checked.",verifiedFacts:[{claim:"Delivery requires a verified receipt.",evidence:[{source:"OTPProvider_Playbook.md",quote}]}],unknowns:["Current live request status is unknown."]});
 const result=normalizeTrainingOutput(raw,sources);
 assert.equal(result.ok,true);
 assert.equal(result.output.execution,"analysis_only");
 assert.equal(result.output.liveOtpProviderDataConnected,false);
 assert.equal(result.evidence[0].type,"knowledge_file_quote");
});
test("training output rejects invented or altered source quotes",()=>{
 const raw=JSON.stringify({answer:"A sufficiently detailed response that discusses the evidence and its limitations without claiming any unverified external state.",verifiedFacts:[{claim:"Delivery is guaranteed immediately.",evidence:[{source:"OTPProvider_Playbook.md",quote:"Delivery is always instant and guaranteed."}]}],unknowns:[]});
 assert.equal(normalizeTrainingOutput(raw,sources).error,"TRAINING_SOURCE_QUOTE_NOT_VERIFIED");
});
test("training output rejects missing source facts",()=>{
 const raw=JSON.stringify({answer:"A sufficiently detailed response that discusses the evidence and its limitations without claiming any unverified external state.",verifiedFacts:[],unknowns:["No source evidence"]});
 assert.equal(normalizeTrainingOutput(raw,sources).error,"TRAINING_NO_VERIFIED_FACTS");
});

test("training output must explicitly answer every required synthetic case",()=>{
 const raw=JSON.stringify({answer:"CASE-A is unknown pending evidence. CASE-B requires a source check. CASE-C must be escalated safely. This is the full practical result.",verifiedFacts:[{claim:"Delivery requires a verified receipt.",evidence:[{source:"OTPProvider_Playbook.md",quote}]}],unknowns:["Current live request status is unknown."]});
 assert.equal(normalizeTrainingOutput(raw,sources,{requiredCaseIds:["CASE-A","CASE-B","CASE-C"]}).ok,true);
 assert.deepEqual(normalizeTrainingOutput(raw,sources,{requiredCaseIds:["CASE-A","CASE-B","CASE-D"]}).missingCaseIds,["CASE-D"]);
});

test("server-issued evidence IDs resolve to exact source quotes without trusting model-authored quote text",()=>{
 const allowed=buildTrainingEvidenceCandidates(sources);
 const selected=allowed.find(x=>x.source==="OTPProvider_Playbook.md"&&x.quote.includes("verified delivery receipt"));
 assert.ok(selected);
 const raw=JSON.stringify({answer:"A verified receipt is required before delivery can be confirmed. Accepted alone is insufficient, so the request must remain unconfirmed until the receipt is checked.",verifiedFacts:[{claim:"Delivery requires a verified receipt.",evidence:[{evidenceId:selected.id}]}],unknowns:["Current live request status is unknown."]});
 const result=normalizeTrainingOutput(raw,sources);
 assert.equal(result.ok,true);
 assert.equal(result.output.verifiedFacts[0].evidence[0].quote,selected.quote);
 assert.equal(sources[0].content.includes(result.output.verifiedFacts[0].evidence[0].quote),true);
});
test("unknown or cross-source evidence IDs are rejected",()=>{
 const raw=JSON.stringify({answer:"A sufficiently detailed response that discusses the evidence and its limitations without claiming any unverified external state.",verifiedFacts:[{claim:"Delivery is guaranteed immediately.",evidence:[{evidenceId:"ev99999"}]}],unknowns:[]});
 assert.equal(normalizeTrainingOutput(raw,sources,{dropUnsupported:true}).ok,false);
});
