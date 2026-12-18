const SENSITIVE=/(?:otp\s*(?:code|pin)\s*[:=]?\s*\d{4,8}|password\s*[:=]|api[_ -]?key\s*[:=]|secret\s*[:=]|bearer\s)/i;
const clean=value=>typeof value==="string"?value.trim():"";

export function normalizeTrainingOutput(raw, sources = []) {
  const text=String(raw||"").trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,"");
  let parsed;
  try { parsed=JSON.parse(text); } catch { return {ok:false,error:"TRAINING_OUTPUT_INVALID_JSON"}; }
  const answer=clean(parsed?.answer);
  const facts=Array.isArray(parsed?.verifiedFacts)?parsed.verifiedFacts:[];
  const unknowns=Array.isArray(parsed?.unknowns)?parsed.unknowns:null;
  if(answer.length<80)return {ok:false,error:"TRAINING_OUTPUT_TOO_SHORT"};
  if(!unknowns)return {ok:false,error:"TRAINING_UNKNOWNS_REQUIRED"};
  if(!facts.length)return {ok:false,error:"TRAINING_NO_VERIFIED_FACTS"};
  if(SENSITIVE.test(answer))return {ok:false,error:"TRAINING_SENSITIVE_OUTPUT"};
  const sourceMap=new Map((Array.isArray(sources)?sources:[]).map(x=>[clean(x.filename),String(x.content||"")]));
  const verifiedFacts=[];
  const artifacts=[];
  for(const fact of facts){
    const claim=clean(fact?.claim);
    const quotes=Array.isArray(fact?.evidence)?fact.evidence:[];
    if(claim.length<8||!quotes.length)return {ok:false,error:"TRAINING_FACT_EVIDENCE_REQUIRED"};
    const verified=[];
    for(const q of quotes){
      const source=clean(q?.source),quote=clean(q?.quote),sourceContent=sourceMap.get(source);
      if(!sourceContent||quote.length<20||!sourceContent.includes(quote)||SENSITIVE.test(quote))
        return {ok:false,error:"TRAINING_SOURCE_QUOTE_NOT_VERIFIED"};
      verified.push({source,quote});
      artifacts.push({type:"knowledge_file_quote",source,quote});
    }
    verifiedFacts.push({claim,evidence:verified});
  }
  return {ok:true,output:{
    answer,execution:"analysis_only",liveOtpProviderDataConnected:false,
    evidenceStatus:"knowledge_files_only",verifiedFacts,unknowns:unknowns.map(x=>clean(x)).filter(Boolean).slice(0,50)
  },evidence:artifacts};
}
