// Operational alerts computed from stored records only (nothing is stored or invented). Pure function.
import { deriveQualification } from "./qualification.js";
const SEV = { high: 0, medium: 1, info: 2 };
const OPEN = new Set(["queued", "assigned", "in_progress", "review", "waiting_approval", "blocked"]);
const errClass = e => /TIMEOUT/i.test(e || "") ? "MODEL_TIMEOUT" : /BUSY|high demand|503|429/i.test(e || "") ? "MODEL_BUSY" : e ? "OTHER" : "UNKNOWN";

export function buildAlerts({ now = new Date(), tasks = [], runs = [], approvals = [], agents = [] }) {
  const t = now.getTime(), H = 3600000, out = [];
  const push = (a) => out.push({ source: "database_records", ...a });
  const open = tasks.filter(x => OPEN.has(x.status));

  for (const x of open) if (x.due_at && Date.parse(x.due_at) < t && !["review", "waiting_approval"].includes(x.status))
    push({ type: "task_overdue", severity: x.priority === "high" || x.priority === "urgent" ? "high" : "medium", subject: x.title, ref: x.id, agentId: x.agent_id, since: x.due_at });
  for (const x of open) if (x.status === "in_progress" && Date.parse(x.updated_at) < t - 0.5 * H)
    push({ type: "task_stalled", severity: "high", subject: x.title, ref: x.id, agentId: x.agent_id, since: x.updated_at, detail: "قيد التنفيذ منذ أكثر من 30 دقيقة بلا تحديث" });
  for (const x of open) if (x.status === "blocked") push({ type: "task_blocked", severity: "medium", subject: x.title, ref: x.id, agentId: x.agent_id, since: x.updated_at });

  const failed = runs.filter(r => r.status === "failed" && Date.parse(r.created_at) > t - 24 * H);
  const byClass = {};
  for (const r of failed) (byClass[errClass(r.error)] ||= []).push(r);
  for (const [cls, list] of Object.entries(byClass)) push({ type: "runs_failed", severity: list.length >= 3 ? "high" : "medium", subject: cls, count: list.length, detail: "تشغيلات فاشلة خلال 24 ساعة", since: list.map(r => r.created_at).sort()[0] });

  for (const a of approvals) if (a.status === "pending" && Date.parse(a.created_at) < t - 24 * H)
    push({ type: "approval_waiting", severity: "medium", subject: a.action_type, ref: a.id, since: a.created_at, detail: "طلب موافقة بشرية معلّق أكثر من 24 ساعة" });

  const queuedUnqualified = new Set();
  for (const ag of agents) {
    const q = deriveQualification(ag.training);
    if (q.state === "SUSPENDED") push({ type: "agent_suspended", severity: "info", subject: ag.name, ref: ag.id, detail: q.reason });
    const mine = open.filter(x => x.agent_id === ag.id && x.status !== "review");
    if (q.state !== "QUALIFIED" && mine.length && !queuedUnqualified.has(ag.id)) {
      queuedUnqualified.add(ag.id);
      push({ type: "unqualified_with_tasks", severity: "high", subject: ag.name, ref: ag.id, count: mine.length, detail: "لديه مهام مفتوحة وهو " + q.state });
    }
  }
  const queued = open.filter(x => x.status === "queued").length;
  const lastRun = runs.map(r => Date.parse(r.created_at)).filter(Number.isFinite).sort((a, b) => b - a)[0];
  if (queued && (!lastRun || lastRun < t - 26 * H)) push({ type: "worker_stalled", severity: "high", subject: "المشغّل الدوري", count: queued, detail: "مهام في الانتظار ولا تشغيل مسجل خلال 26 ساعة", since: lastRun ? new Date(lastRun).toISOString() : null });

  out.sort((a, b) => SEV[a.severity] - SEV[b.severity]);
  return { generatedAt: now.toISOString(), counts: { high: out.filter(a => a.severity === "high").length, medium: out.filter(a => a.severity === "medium").length, info: out.filter(a => a.severity === "info").length }, alerts: out.slice(0, 100) };
}
