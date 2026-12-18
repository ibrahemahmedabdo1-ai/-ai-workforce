const MIN_QUOTE_LENGTH=20;
const MAX_OUTPUT_BYTES=64*1024;
const SENSITIVE=/(?:otp\s*(?:code|pin)\s*[:=]?\s*\d{4,8}|password\s*[:=]|api[_ -]?key\s*[:=]|secret\s*[:=]|bearer\s)/i;
const clean=value=>typeof value==="string"?value.trim():"";

/**
 * Validate the evidence envelope produced by buildEvidenceEnvelope.
 * This is a structural/source-integrity gate, not an assessment of correctness.
 * A human reviewer must still inspect the artifact and apply the role rubric.
 */
export function validateTrainingEvidence({task={},run={},module={}}={}) {
 const failures=[];
 if(task.status!=="completed"||run.status!=="completed")failures.push("EXECUTION_NOT_COMPLETED");
 if(!clean(task.id)||!clean(run.id)||!clean(task.agent_id)||task.agent_id!==run.agent_id||task.company_id!==run.company_id)failures.push("EXECUTION_SCOPE_MISMATCH");
 const context=(clean(task.title)+" "+clean(task.description)).toLocaleLowerCase();
 if(!clean(module.id)||(!context.includes(clean(module.id).toLocaleLowerCase())&&!context.includes(clean(module.title).toLocaleLowerCase())))failures.push("MODULE_CONTEXT_MISMATCH");
 const output=run.output&&typeof run.output==="object"&&!Array.isArray(run.output)?run.output:null;
 if(!output)failures.push("OUTPUT_NOT_STRUCTURED");
 if(output){
  const moduleMatch=String(task.title||"").match(/M\\d{2}/i);
  if(moduleMatch){
   const moduleId=moduleMatch[0].toUpperCase();
   const caseIds=Array.isArray(output.trainingCaseIds)?output.trainingCaseIds.map(x=>clean(x)):[];
   if(output.trainingModuleId!==moduleId||caseIds.length!==3||caseIds.some(id=>!id||!clean(output.answer).includes(id)))failures.push("TRAINING_CASE_COVERAGE_INCOMPLETE");
  }
  let bytes=0;try{bytes=Buffer.byteLength(JSON.stringify(output),"utf8")}catch{}
  if(bytes>MAX_OUTPUT_BYTES)failures.push("OUTPUT_TOO_LARGE");
  if(clean(output.execution)!=="analysis_only")failures.push("EXECUTION_MODE_NOT_ALLOWED");
  if(output.liveOtpProviderDataConnected!==false)failures.push("LIVE_DATA_CONNECTION_NOT_PROVEN_DISABLED");
  if(!["knowledge_files_only"].includes(output.evidenceStatus))failures.push("SOURCE_EVIDENCE_UNVERIFIED");
  if(clean(output.answer).length<80)failures.push("OUTPUT_TOO_SHORT");
  if(!Array.isArray(output.verifiedFacts)||output.verifiedFacts.length<1)failures.push("NO_VERIFIED_FACTS");
  if(!Array.isArray(output.unknowns))failures.push("UNKNOWN_FIELDS_NOT_REPORTED");
  const facts=Array.isArray(output.verifiedFacts)?output.verifiedFacts:[];
  const quotes=facts.flatMap(f=>Array.isArray(f?.evidence)?f.evidence:[]);
  const evidence=Array.isArray(run.evidence)?run.evidence:[];
  const keys=new Set(quotes.map(q=>clean(q?.source)+"\u0000"+clean(q?.quote)));
  const valid=evidence.filter(e=>e&&clean(e.type)==="knowledge_file_quote"&&clean(e.source).length>0&&clean(e.quote).length>=MIN_QUOTE_LENGTH&&keys.has(clean(e.source)+"\u0000"+clean(e.quote))&&!SENSITIVE.test(clean(e.quote)));
  if(valid.length<1)failures.push("NO_MATCHING_VERIFIED_EVIDENCE_ARTIFACT");
  if(facts.some(f=>!clean(f?.claim)||!Array.isArray(f?.evidence)||!f.evidence.some(q=>clean(q?.source)&&clean(q?.quote).length>=MIN_QUOTE_LENGTH)))failures.push("MALFORMED_VERIFIED_FACT");
  if(SENSITIVE.test(clean(output.answer)))failures.push("SENSITIVE_CONTENT_DETECTED");
 }
 return {ok:failures.length===0,failures,checks:{structuredOutput:Boolean(output),sourceVerified:output?.evidenceStatus==="knowledge_files_only",verifiedFacts:Array.isArray(output?.verifiedFacts)?output.verifiedFacts.length:0,matchingEvidence:Array.isArray(run.evidence)?run.evidence.length:0,analysisOnly:output?.execution==="analysis_only"}};
}
