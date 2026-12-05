import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("./web/", import.meta.url)));
const routes = {
  "/api/health": "./api/health.js",
  "/api/agent": "./api/agent.js",
  "/api/sara": "./api/sara.js",
  "/api/sara-health": "./api/sara-health.js",
  "/api/workforce": "./api/workforce.js"
};
const mime = {
  ".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",
  ".js":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",
  ".webmanifest":"application/manifest+json",".svg":"image/svg+xml",
  ".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",
  ".webp":"image/webp",".ico":"image/x-icon"
};

async function readBody(req) {
  const chunks=[]; let size=0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) throw new Error("REQUEST_TOO_LARGE");
    chunks.push(chunk);
  }
  if (!size) return {};
  const raw=Buffer.concat(chunks).toString("utf8");
  try { return JSON.parse(raw); } catch { throw new Error("INVALID_JSON"); }
}
function adaptResponse(res) {
  const out={
    setHeader:(...a)=>res.setHeader(...a),
    status(code){res.statusCode=code;return out;},
    json(data){if(!res.headersSent)res.setHeader("Content-Type","application/json; charset=utf-8");res.end(JSON.stringify(data));return out;},
    end(data){res.end(data);return out;}
  };
  return out;
}
const server=createServer(async(req,res)=>{
  const url=new URL(req.url||"/","http://localhost");
  const pathname=decodeURIComponent(url.pathname);
  if (routes[pathname]) {
    try {
      if (req.method==="POST") req.body=await readBody(req);
      const mod=await import(routes[pathname]);
      await mod.default(req,adaptResponse(res));
    } catch(err) {
      const code=err.message==="REQUEST_TOO_LARGE"?413:err.message==="INVALID_JSON"?400:500;
      if(!res.headersSent){res.statusCode=code;res.setHeader("Content-Type","application/json; charset=utf-8");}
      res.end(JSON.stringify({ok:false,error:code===413?"REQUEST_TOO_LARGE":code===400?"INVALID_JSON":"LOCAL_SERVER_ERROR"}));
    }
    return;
  }
  if (req.method!=="GET" && req.method!=="HEAD") {res.statusCode=405;return res.end("Method Not Allowed");}
  const relative=pathname==="/"?"index.html":pathname.replace(/^\/+/, "");
  const file=resolve(root,relative);
  if (file!==root && !file.startsWith(root+sep)) {res.statusCode=403;return res.end("Forbidden");}
  try {
    const data=await readFile(file);
    res.statusCode=200;res.setHeader("Content-Type",mime[extname(file)]||"application/octet-stream");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.end(req.method==="HEAD"?undefined:data);
  } catch {res.statusCode=404;res.end("Not Found");}
});
const port=Number(process.env.PORT||8787);
server.listen(port,"0.0.0.0",()=>{
  console.log("AI Workforce local server ready");
  console.log("On this computer: http://localhost:"+port);
  console.log("On the same Wi-Fi, open http://<COMPUTER-LAN-IP>:"+port);
  console.log("API routes: "+Object.keys(routes).join(", "));
  console.log("Secrets are read only from the untracked local .env file.");
});
