const SENSITIVE=/(?:otp\s*(?:code|pin)\s*[:=]?\s*\d{4,8}|password\s*[:=]|api[_ -]?key\s*[:=]|secret\s*[:=]|bearer\s)/i;
const clean=value=>typeof value==="string"?value.trim():"";

/**
 * Strict by default. With { dropUnsupported: true } a fact whose evidence is missing or whose quote is not found
 * verbatim in the source is NOT accepted: it is removed from verifiedFacts, listed in rejectedClaims (claim text only),
 * and the run still fails unless at least one fact is fully verified.
 */
export function normalizeTrainingOutput(raw, sources = [], { dropUnsupported = false, requiredCaseIds = [] } = {}) {
  const text=String(raw||"").trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,"");
  let parsed;
  try { parsed=JSON.parse(text); } catch { return {ok:false,error:"TRAINING_OUTPUT_INVALID_JSON"}; }
  const answer=clean(parsed?.answer);
  const facts=Array.isArray(parsed?.verifiedFacts)?parsed.verifiedFacts:[];
  const unknowns=Array.isArray(parsed?.unknowns)?parsed.unknowns:null;
  if(answer.length<80)return {ok:false,error:"TRAINING_OUTPUT_TOO_SHORT"};
  const missingCaseIds=(Array.isArray(requiredCaseIds)?requiredCaseIds:[]).filter(id=>!answer.includes(String(id)));
  if(missingCaseIds.length)return {ok:false,error:"TRAINING_CASES_INCOMPLETE",missingCaseIds};
  if(!unknowns)return {ok:false,error:"TRAINING_UNKNOWNS_REQUIRED"};
  if(!facts.length)return {ok:false,error:"TRAINING_NO_VERIFIED_FACTS"};
  if(SENSITIVE.test(answer))return {ok:false,error:"TRAINING_SENSITIVE_OUTPUT"};
  const sourceMap=new Map((Array.isArray(sources)?sources:[]).map(x=>[clean(x.filename),String(x.content||"")]));
  const verifiedFacts=[];
  const artifacts=[];
  const seen=new Set();
  const rejectedClaims=[];
  for(const fact of facts){
    const claim=clean(fact?.claim);
    const quotes=Array.isArray(fact?.evidence)?fact.evidence:[];
    if(claim.length<8||!quotes.length){
      if(dropUnsupported){rejectedClaims.push({claim:claim.slice(0,200),reason:"TRAINING_FACT_EVIDENCE_REQUIRED"});continue;}
      return {ok:false,error:"TRAINING_FACT_EVIDENCE_REQUIRED"};
    }
    const verified=[];let bad=false;
    for(const q of quotes){
      const source=clean(q?.source),quote=clean(q?.quote),sourceContent=sourceMap.get(source);
      if(!sourceContent||quote.length<20||!sourceContent.includes(quote)||SENSITIVE.test(quote)){bad=true;break;}
      verified.push({source,quote});
    }
    if(bad){
      if(dropUnsupported){rejectedClaims.push({claim:claim.slice(0,200),reason:"TRAINING_SOURCE_QUOTE_NOT_VERIFIED"});continue;}
      return {ok:false,error:"TRAINING_SOURCE_QUOTE_NOT_VERIFIED"};
    }
    for(const v of verified){const k=v.source+"\u0000"+v.quote;if(!seen.has(k)){seen.add(k);artifacts.push({type:"knowledge_file_quote",source:v.source,quote:v.quote});}}
    verifiedFacts.push({claim,evidence:verified});
  }
  if(!verifiedFacts.length)return {ok:false,error:rejectedClaims[0]?.reason||"TRAINING_NO_VERIFIED_FACTS",rejectedClaims};
  return {ok:true,rejectedClaims,output:{
    answer,execution:"analysis_only",liveOtpProviderDataConnected:false,
    evidenceStatus:"knowledge_files_only",verifiedFacts,unknowns:unknowns.map(x=>clean(x)).filter(Boolean).slice(0,50),
    ...(rejectedClaims.length?{rejectedClaims}:{})
  },evidence:artifacts};
}
