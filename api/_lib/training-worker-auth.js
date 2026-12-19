// Identity for the automated training worker. It is a SERVICE identity, deliberately separate from
//  - the owner access code (never accepted here, never used to call the worker), and
//  - the shift-scheduler identity in server/handlers/worker.js (different audience, workflow and branch).
// Proof = GitHub Actions OIDC token minted for one specific workflow file on one specific branch.
import { createPublicKey, verify } from "node:crypto";

export const TRAINING_WORKER = Object.freeze({
  issuer: "https://token.actions.githubusercontent.com",
  audience: "ai-workforce-training-worker",
  repository: "ibrahemahmedabdo1-ai/-ai-workforce",
  refs: Object.freeze(["refs/heads/feat/sara-dalia-3d-world"]),
  workflowFile: ".github/workflows/training-worker.yml",
  events: Object.freeze(["push", "workflow_dispatch"]),
  maxTokenAgeSec: 600,
  company: "code-empire",
  project: "proj-otpprovider",
  // Everything this identity may ask for. Owner approval is intentionally absent.
  allowedActions: Object.freeze(["training.snapshot", "task.create", "task.run", "training.queue.next", "training.queue.release", "training.queue.requeue", "training.queue.report", "training.module.review", "training.assessment.review"]),
});

/** Preview-only guard: the worker never runs against Production. */
export const isPreviewRuntime = (env = process.env) => env.VERCEL_ENV === "preview";
/** Actions a verified worker request may perform on a given handler. */
export const workerMayCall = (req, action, handlerActions) => req?.trainingWorker?.verified === true && TRAINING_WORKER.allowedActions.includes(action) && handlerActions.includes(action) && action !== "training.owner.approve";

let cachedKeys = null, cachedUntil = 0;
async function defaultJwks() {
  if (cachedKeys && Date.now() < cachedUntil) return cachedKeys;
  const r = await fetch(TRAINING_WORKER.issuer + "/.well-known/jwks", { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error("JWKS_UNAVAILABLE");
  const j = await r.json(); cachedKeys = Array.isArray(j.keys) ? j.keys : []; cachedUntil = Date.now() + 3600_000;
  return cachedKeys;
}

/** Returns verified identity or null. `getJwks` and `nowSec` are injectable for tests. */
export async function verifyTrainingWorkerToken(authHeader, { getJwks = defaultJwks, nowSec = Math.floor(Date.now() / 1000) } = {}) {
  try {
    const h = String(authHeader || ""); const token = h.startsWith("Bearer ") ? h.slice(7) : "";
    const parts = token.split("."); if (parts.length !== 3) return null;
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const c = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!["RS256", "ES256"].includes(header.alg) || !header.kid) return null;
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    const T = TRAINING_WORKER;
    if (c.iss !== T.issuer || !aud.includes(T.audience) || c.repository !== T.repository) return null;
    if (!T.refs.includes(c.ref) || c.workflow_ref !== `${T.repository}/${T.workflowFile}@${c.ref}`) return null;
    if (!T.events.includes(c.event_name)) return null;
    if (!(Number(c.exp) > nowSec) || Number(c.iat) > nowSec + 30 || nowSec - Number(c.iat) > T.maxTokenAgeSec) return null;
    if (!c.run_id || !c.sub) return null;
    const jwk = (await getJwks()).find((k) => k.kid === header.kid && k.kty === (header.alg === "RS256" ? "RSA" : "EC") && (header.alg !== "ES256" || k.crv === "P-256"));
    if (!jwk) return null;
    const key = createPublicKey({ key: jwk, format: "jwk" });
    const data = Buffer.from(parts[0] + "." + parts[1]); const sig = Buffer.from(parts[2], "base64url");
    const ok = header.alg === "RS256" ? verify("RSA-SHA256", data, key, sig) : verify("SHA256", data, { key, dsaEncoding: "ieee-p1363" }, sig);
    return ok ? { runId: String(c.run_id), attempt: String(c.run_attempt || "1"), sub: String(c.sub), ref: c.ref, event: c.event_name } : null;
  } catch { return null; }
}
