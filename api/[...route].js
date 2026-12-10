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
  "workforce": () => import("../server/handlers/workforce.js"),
};

export default async function handler(req, res) {
  const raw = req.query?.route;
  const parts = Array.isArray(raw) ? raw : String(raw || "").split("/").filter(Boolean);
  const name = parts[0] || "";
  const load = handlers[name];
  if (!load) return res.status(404).json({ ok: false, error: "NOT_FOUND" });
  try {
    const mod = await load();
    return await mod.default(req, res);
  } catch (error) {
    console.error("API handler failed", name, error);
    if (!res.headersSent) return res.status(500).json({ ok: false, error: "INTERNAL_ERROR" });
  }
}
