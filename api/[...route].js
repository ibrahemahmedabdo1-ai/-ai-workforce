import { runWithTiming, summarize } from "../api/_lib/timing-core.js";
const handlers = {
  "access": () => import("../server/handlers/access.js"),
  "agent": () => import("../server/handlers/agent.js"),
  "dalia": () => import("../server/handlers/dalia.js"),
  "health": () => import("../server/handlers/health.js"),
  "image": () => import("../server/handlers/image.js"),
  "sara-approval": () => import("../server/handlers/sara-approval.js"),
  "sara-health": () => import("../server/handlers/sara-health.js"),
  "sara": () => import("../server/handlers/sara.js"),
  "support-draft": () => import("../server/handlers/support-draft.js"),
  "team": () => import("../server/handlers/team.js"),
  "trio": () => import("../server/handlers/trio.js"),
  "worker": () => import("../server/handlers/worker.js"),
  "training-worker": () => import("../server/handlers/training-worker.js"),
  "workforce": () => import("../server/handlers/workforce.js"),
  "workforce-bridge": () => import("../server/handlers/workforce-bridge.js"),
  "reviewer": () => import("../server/handlers/reviewer.js"),
  "ai-reviewer": () => import("../server/handlers/ai-reviewer.js"),
};

function getRouteName(req) {
  const queryRoute = req.query?.route ?? req.query?.catchAll ?? req.query?.path;
  const queryParts = Array.isArray(queryRoute)
    ? queryRoute
    : typeof queryRoute === "string"
      ? queryRoute.split("/").filter(Boolean)
      : [];

  if (queryParts.length) return queryParts[0];

  // Vercel's catch-all parameter can be absent in some CLI/deployment configurations.
  // Derive the endpoint from the original request URL as a safe fallback.
  const pathname = String(req.url || "").split("?")[0];
  const pathParts = pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  return pathParts[0] || "";
}

export default function handler(req, res) {
  return runWithTiming((timing) => handle(req, res, timing));
}

async function handle(req, res, timing) {
  const startedAt = performance.now();
  const name = getRouteName(req);
  // Record end-to-end API duration without logging request bodies, headers, or user data.
  if (typeof res.once === "function") {
    res.once("finish", () => {
      console.info(JSON.stringify({
        event: "api_request_timing",
        route: name || "unknown",
        method: String(req.method || "unknown"),
        status: Number(res.statusCode || 0),
        durationMs: Math.round(performance.now() - startedAt),
        ...summarize(timing)
      }));
    });
  }
  const load = handlers[name];
  if (!load) return res.status(404).json({ ok: false, error: "NOT_FOUND", route: name || null });
  try {
    const mod = await load();
    return await mod.default(req, res);
  } catch (error) {
    console.error("API handler failed", name, error);
    if (!res.headersSent) return res.status(500).json({ ok: false, error: "INTERNAL_ERROR" });
  }
}
