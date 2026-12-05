import { neon } from "@neondatabase/serverless";
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET") return res.status(405).json({ok:false});
 const result={ok:true,service:"Sara Personal API",databaseConfigured:!!process.env.DATABASE_URL,modelConfigured:!!process.env.GEMINI_API_KEY,accessControlConfigured:!!process.env.WORKFORCE_ACCESS_CODE,databaseConnected:false};
 if(!process.env.DATABASE_URL) return res.status(503).json(result);
 try{const sql=neon(process.env.DATABASE_URL);await sql`SELECT 1 AS ok`;result.databaseConnected=true;return res.status(200).json(result);}
 catch(e){return res.status(503).json({...result,ok:false,error:"DATABASE_UNAVAILABLE"});}
}
