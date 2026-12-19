import { neon } from "../../api/_lib/neon-timed.js";
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET") return res.status(405).json({ok:false});
 const result={ok:true,service:"Sara Personal + Workforce API",databaseConfigured:!!process.env.DATABASE_URL,workforceDatabaseConfigured:!!process.env.WORKFORCE_DATABASE_URL,modelConfigured:!!process.env.GEMINI_API_KEY,accessControlConfigured:!!process.env.WORKFORCE_ACCESS_CODE,cronConfigured:!!process.env.CRON_SECRET,databaseConnected:false,workforceDatabaseConnected:false};
 if(!process.env.DATABASE_URL||!process.env.WORKFORCE_DATABASE_URL) return res.status(503).json(result);
 try{
  const personal=neon(process.env.DATABASE_URL),workforce=neon(process.env.WORKFORCE_DATABASE_URL);
  const [p,w]=await Promise.all([personal`SELECT 1 AS ok`,workforce`SELECT 1 AS ok`]);
  result.databaseConnected=!!p[0]?.ok;result.workforceDatabaseConnected=!!w[0]?.ok;
  return res.status(200).json(result);
 }catch(e){return res.status(503).json({...result,ok:false,error:"DATABASE_UNAVAILABLE"});}
}
