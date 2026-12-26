// Shift / daily report computed ONLY from stored records. Missing records are reported as missing, never filled in.
export function buildShiftReport({ agent, from, to, now = new Date(), tasks = [], runs = [], attendance = [], reports = [] }) {
  const inWin = t => { const x = Date.parse(t); return Number.isFinite(x) && x >= Date.parse(from) && x < Date.parse(to); };
  const mine = tasks.filter(t => t.agent_id === agent.id);
  const received = mine.filter(t => inWin(t.created_at));
  const completed = mine.filter(t => t.status === "completed" && inWin(t.updated_at));
  const open = mine.filter(t => !["completed", "cancelled"].includes(t.status));
  const late = open.filter(t => t.due_at && Date.parse(t.due_at) < now.getTime());
  const issues = mine.filter(t => ["blocked", "failed"].includes(t.status));
  const myRuns = runs.filter(r => r.agent_id === agent.id && inWin(r.created_at || r.started_at));
  const failedRuns = myRuns.filter(r => r.status === "failed");
  const att = attendance.filter(a => a.agent_id === agent.id && inWin(a.check_in));
  const filed = reports.filter(r => r.agent_id === agent.id && inWin(r.submitted_at));
  const decided = completed.length + issues.length;
  return {
    agent: { id: agent.id, name: agent.name }, window: { from, to },
    counts: { received: received.length, completed: completed.length, open: open.length, late: late.length, openIssues: issues.length, runs: myRuns.length, failedRuns: failedRuns.length },
    lateTasks: late.map(t => ({ id: t.id, title: t.title, dueAt: t.due_at })),
    openIssues: issues.map(t => ({ id: t.id, title: t.title, status: t.status })),
    failureReasons: failedRuns.map(r => ({ runId: r.id, error: String(r.error || "غير مسجل").slice(0, 160) })),
    attendance: att.length ? att.map(a => ({ status: a.status, checkIn: a.check_in, checkOut: a.check_out })) : null,
    filedReports: filed.map(r => ({ type: r.report_type, submittedAt: r.submitted_at })),
    performance: { completionRate: decided ? Math.round(completed.length / decided * 100) : null, basis: decided + " مهمة محسومة" },
    dataGaps: [att.length ? null : "لا يوجد سجل حضور في هذه الفترة", filed.length ? null : "لم يُرفع تقرير بداية/نهاية وردية", myRuns.length ? null : "لا توجد تشغيلات مسجلة"].filter(Boolean),
    source: "database_records"
  };
}
