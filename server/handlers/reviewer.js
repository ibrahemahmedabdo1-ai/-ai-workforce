import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { neon } from "../../api/_lib/neon-timed.js";
import { buildTrainingPlan, getTrainingProgress, evaluateTrainingAssessment } from "../../api/_lib/training.js";
import { validateTrainingEvidence } from "../../api/_lib/training-evidence.js";
import { deriveQualification } from "../../api/_lib/qualification.js";
import { evaluateModuleRubric, evaluateFinalAssessmentRubric } from "../../api/_lib/training-rubric.js";

const hashToken = token => createHash("sha256").update(token).digest("hex");
const hashPassword = password => {
  const salt = randomBytes(16).toString("hex");
  return "scrypt-v1$" + salt + "$" + scryptSync(password, salt, 64).toString("hex");
};
const verifyPassword = (password, encoded) => {
  const parts = String(encoded || "").split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt-v1" || !/^[a-f0-9]{32}$/.test(parts[1]) || !/^[a-f0-9]{128}$/.test(parts[2])) return false;
  const actual = scryptSync(password, parts[1], 64);
  const expected = Buffer.from(parts[2], "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};
const sendAudit = (sql, company, actor, actorType, event, resource, id, details = {}) =>
  sql`INSERT INTO wf_audit_events(company_id,actor_id,actor_type,event_type,resource_type,resource_id,details)
      VALUES(${company},${actor},${actorType},${event},${resource},${id},${JSON.stringify(details)}::jsonb)`;

function response(res, status, body) { return res.status(status).json(body); }
function cookieToken(req) {
  const cookie = String(req.headers.cookie || "");
  const match = cookie.split(";").map(x => x.trim()).find(x => x.startsWith("aw_reviewer_session="));
  return match ? decodeURIComponent(match.slice("aw_reviewer_session=".length)) : "";
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return response(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED" });
  if (!process.env.WORKFORCE_DATABASE_URL) return response(res, 503, { ok: false, error: "DATABASE_NOT_CONFIGURED" });
  const sql = neon(process.env.WORKFORCE_DATABASE_URL);
  const body = req.body || {};
  try {
    if (body.action === "reviewer.create") {
      const configured = String(process.env.WORKFORCE_ACCESS_CODE || "");
      const supplied = String(req.headers["x-workforce-access-code"] || "");
      const valid = configured && supplied.length === configured.length &&
        timingSafeEqual(createHash("sha256").update(supplied).digest(), createHash("sha256").update(configured).digest());
      if (!valid) return response(res, 401, { ok: false, error: "OWNER_AUTH_REQUIRED" });
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const companyIds = [...new Set((Array.isArray(body.companyIds) ? body.companyIds : []).map(x => String(x).trim()).filter(Boolean))].slice(0, 20);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 14 || password.length > 200 || !companyIds.length)
        return response(res, 400, { ok: false, error: "INVALID_REVIEWER_INPUT", message: "أدخل بريدًا صحيحًا وكلمة مرور لا تقل عن 14 حرفًا وشركة واحدة على الأقل." });
      const owners = await sql`SELECT id FROM wf_users WHERE role='owner' AND status='active' ORDER BY created_at ASC LIMIT 2`;
      if (owners.length !== 1) return response(res, 503, { ok: false, error: "OWNER_MAPPING_INVALID" });
      const allowed = await sql`SELECT company_id FROM wf_memberships WHERE user_id=${owners[0].id} AND status='active' AND company_id = ANY(${companyIds})`;
      const allowedIds = new Set(allowed.map(x => x.company_id));
      if (companyIds.some(id => !allowedIds.has(id))) return response(res, 403, { ok: false, error: "COMPANY_ACCESS_DENIED" });
      const existing = await sql`SELECT id FROM wf_users WHERE lower(email)=${email} LIMIT 1`;
      if (existing.length) return response(res, 409, { ok: false, error: "REVIEWER_EMAIL_EXISTS" });
      const userId = randomUUID();
      await sql`INSERT INTO wf_users(id,email,password_hash,role,status) VALUES(${userId},${email},${hashPassword(password)},'support','active')`;
      for (const companyId of companyIds) {
        const roleId = "training-reviewer:" + companyId;
        await sql`INSERT INTO wf_roles(id,company_id,name,permissions)
          VALUES(${roleId},${companyId},'Training Reviewer', '["training.review","training.assessment.review"]'::jsonb)
          ON CONFLICT(id) DO UPDATE SET permissions='["training.review","training.assessment.review"]'::jsonb`;
        await sql`INSERT INTO wf_memberships(company_id,user_id,membership_role,role_id,status)
          VALUES(${companyId},${userId},'support',${roleId},'active')`;
        await sendAudit(sql, companyId, owners[0].id, "owner", "training.reviewer.created", "reviewer", userId, { email, permissions: ["training.review","training.assessment.review"] });
      }
      return response(res, 201, { ok: true, reviewer: { id: userId, email, companyIds, role: "training_reviewer" } });
    }

    if (body.action === "reviewer.login") {
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (!email || !password || password.length > 200) return response(res, 400, { ok: false, error: "INVALID_CREDENTIALS" });
      const rows = await sql`SELECT id,email,password_hash,role,status FROM wf_users WHERE lower(email)=${email} LIMIT 1`;
      if (rows.length !== 1 || rows[0].status !== "active" || rows[0].role !== "support" || !verifyPassword(password, rows[0].password_hash))
        return response(res, 401, { ok: false, error: "INVALID_CREDENTIALS", message: "بيانات المراجع غير صحيحة." });
      const memberships = await sql`SELECT m.company_id,m.membership_role,r.permissions FROM wf_memberships m
        JOIN wf_roles r ON r.id=m.role_id AND r.company_id=m.company_id
        WHERE m.user_id=${rows[0].id} AND m.status='active' AND m.membership_role='support'`;
      const scopes = memberships.filter(m => Array.isArray(m.permissions) && m.permissions.includes("training.review") && m.permissions.includes("training.assessment.review")).map(m => m.company_id);
      if (!scopes.length) return response(res, 403, { ok: false, error: "REVIEWER_SCOPE_MISSING" });
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
      await sql`INSERT INTO wf_sessions(id,user_id,token_hash,expires_at) VALUES(${randomUUID()},${rows[0].id},${hashToken(token)},${expiresAt})`;
      res.setHeader("Set-Cookie", "aw_reviewer_session=" + encodeURIComponent(token) + "; HttpOnly; Secure; SameSite=Strict; Path=/api/reviewer; Max-Age=43200");
      return response(res, 200, { ok: true, expiresAt, reviewer: { id: rows[0].id, email: rows[0].email, companyIds: scopes, role: "training_reviewer" } });
    }

    const token = cookieToken(req);
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return response(res, 401, { ok: false, error: "REVIEWER_SESSION_REQUIRED" });
    const sessions = await sql`SELECT u.id,u.email,u.role,u.status,s.id session_id FROM wf_sessions s
      JOIN wf_users u ON u.id=s.user_id
      WHERE s.token_hash=${hashToken(token)} AND s.expires_at>now() AND u.status='active' AND u.role='support' LIMIT 1`;
    if (sessions.length !== 1) return response(res, 401, { ok: false, error: "REVIEWER_SESSION_INVALID" });
    const actor = sessions[0];
    if (body.action === "reviewer.logout") {
      await sql`DELETE FROM wf_sessions WHERE id=${actor.session_id}`;
      res.setHeader("Set-Cookie", "aw_reviewer_session=; HttpOnly; Secure; SameSite=Strict; Path=/api/reviewer; Max-Age=0");
      return response(res, 200, { ok: true });
    }
    const company = String(body.companyId || "");
    const memberships = await sql`SELECT m.company_id,r.permissions FROM wf_memberships m
      JOIN wf_roles r ON r.id=m.role_id AND r.company_id=m.company_id
      WHERE m.user_id=${actor.id} AND m.company_id=${company} AND m.status='active' AND m.membership_role='support' LIMIT 1`;
    if (!memberships.length || !Array.isArray(memberships[0].permissions) ||
        !memberships[0].permissions.includes("training.review") || !memberships[0].permissions.includes("training.assessment.review"))
      return response(res, 403, { ok: false, error: "REVIEWER_COMPANY_SCOPE_DENIED" });
    if (body.action === "reviewer.me")
      return response(res, 200, { ok: true, reviewer: { id: actor.id, email: actor.email, companyId: company, role: "training_reviewer" } });

    if (body.action === "reviewer.overview") {
      const employees = await sql`SELECT a.id,a.name,a.role,a.department,a.status,a.project_id,p.name AS project_name
        FROM wf_agents a LEFT JOIN wf_projects p ON p.id=a.project_id AND p.company_id=a.company_id WHERE a.company_id=${company} ORDER BY p.name,a.name`;
      return response(res, 200, { ok: true, companyId: company, employees });
    }

    if (body.action === "training.snapshot") {
      const agentId = String(body.agentId || "");
      const rows = await sql`SELECT a.id,a.name,a.role,a.department,a.status,p.profile_json
        FROM wf_agents a LEFT JOIN wf_agent_profiles p ON p.agent_id=a.id AND p.company_id=a.company_id
        WHERE a.id=${agentId} AND a.company_id=${company} LIMIT 1`;
      if (!rows.length) return response(res, 404, { ok: false, error: "AGENT_NOT_FOUND" });
      const plan = buildTrainingPlan(rows[0]);
      const training = rows[0].profile_json?.training || {};
      return response(res, 200, { ok: true, agent: { id: rows[0].id, name: rows[0].name, role: rows[0].role, department: rows[0].department, status: rows[0].status },
        plan, training, progress: getTrainingProgress(training, plan), qualification: deriveQualification(training) });
    }

    if (body.action === "training.evidence.candidates") {
      const agentId = String(body.agentId || "");
      const plan = await sql`SELECT id FROM wf_agents WHERE id=${agentId} AND company_id=${company} LIMIT 1`;
      if (!plan.length) return response(res, 404, { ok: false, error: "AGENT_NOT_FOUND" });
      const candidates = await sql`SELECT t.id AS task_id,t.title,t.description,r.id AS run_id,r.finished_at
        FROM wf_tasks t JOIN wf_runs r ON r.task_id=t.id AND r.company_id=t.company_id AND r.agent_id=t.agent_id
        WHERE t.company_id=${company} AND t.agent_id=${agentId} AND t.status='completed' AND r.status='completed'
        ORDER BY r.finished_at DESC NULLS LAST LIMIT 100`;
      return response(res, 200, { ok: true, candidates });
    }

    if (body.action === "training.module.review") {
      const agentId = String(body.agentId || ""), moduleId = String(body.moduleId || "");
      const taskId = String(body.taskId || ""), runId = String(body.runId || "");
      const note = String(body.reviewerNote || "").trim().slice(0, 1000);
      if (!agentId || !moduleId || !taskId || !runId || note.length < 8)
        return response(res, 400, { ok: false, error: "TRAINING_REVIEW_INPUT_REQUIRED" });
      const agents = await sql`SELECT id,name,role,department FROM wf_agents WHERE id=${agentId} AND company_id=${company} LIMIT 1`;
      if (!agents.length) return response(res, 404, { ok: false, error: "AGENT_NOT_FOUND" });
      const plan = buildTrainingPlan(agents[0]);
      const module = plan.modules.find(x => x.id === moduleId);
      if (!module) return response(res, 400, { ok: false, error: "INVALID_TRAINING_MODULE" });
      const proof = await sql`SELECT t.id task_id,t.company_id task_company_id,t.agent_id task_agent_id,t.status task_status,t.title task_title,t.description task_description,
          r.id run_id,r.company_id run_company_id,r.agent_id run_agent_id,r.status run_status,r.evidence,r.output
        FROM wf_tasks t JOIN wf_runs r ON r.task_id=t.id AND r.company_id=t.company_id AND r.agent_id=t.agent_id
        WHERE t.id=${taskId} AND r.id=${runId} AND t.company_id=${company} AND t.agent_id=${agentId}
          AND r.agent_id=${agentId} AND t.status='completed' AND r.status='completed' LIMIT 1`;
      if (!proof.length) return response(res, 409, { ok: false, error: "TRAINING_RUN_NOT_VERIFIED" });
      const context = (String(proof[0].task_title || "") + " " + String(proof[0].task_description || "")).toLocaleLowerCase();
      if (!context.includes(String(module.title || "").toLocaleLowerCase()) && !context.includes(moduleId.toLocaleLowerCase()))
        return response(res, 409, { ok: false, error: "TRAINING_TASK_NOT_MODULE_SPECIFIC" });
      const evidenceCheck = validateTrainingEvidence({
        task: { id: proof[0].task_id, company_id: proof[0].task_company_id, agent_id: proof[0].task_agent_id, status: proof[0].task_status, title: proof[0].task_title, description: proof[0].task_description },
        run: { id: proof[0].run_id, company_id: proof[0].run_company_id, agent_id: proof[0].run_agent_id, status: proof[0].run_status, evidence: proof[0].evidence, output: proof[0].output },
        module
      });
      if (!evidenceCheck.ok) return response(res, 409, { ok: false, error: "TRAINING_EVIDENCE_QUALITY_FAILED", checks: evidenceCheck.checks, failures: evidenceCheck.failures });
      const rubric = evaluateModuleRubric(body.rubric, module);
      const evidence = proof[0].evidence;
      const evidenceCount = Array.isArray(evidence) ? evidence.length : (evidence && typeof evidence === "object" ? Object.keys(evidence).length : 0);
      if (!rubric.passed) {
        await sendAudit(sql, company, actor.id, "training_reviewer", "training.module.review.failed", "agent", agentId, { moduleId, taskId, runId, score: rubric.score, criteria: rubric.criteria.map(x => ({ id: x.id, score: x.score, passed: x.passed })), reviewerEmail: actor.email });
        return response(res, 200, { ok: true, passed: false, rubric, progress: null, message: "لم تجتز الوحدة معيار المراجعة؛ لم تُحتسب ضمن التقدم." });
      }
      const completion = { moduleId, status: "passed", reviewedBy: actor.id, reviewedAt: new Date().toISOString(),
        reviewer: { type: "training_reviewer", userId: actor.id, email: actor.email },
        reviewerNote: note, rubric: { score: rubric.score, criteria: rubric.criteria.map(x => ({ id: x.id, score: x.score, evidence: x.evidence, source: x.source })) },
        evidence: { taskId, runId, evidenceCount, trainingCaseIds: proof[0].output.trainingCaseIds } };
      const saved = await sql`UPDATE wf_agent_profiles SET profile_json=jsonb_set(
          COALESCE(profile_json,'{}'::jsonb),'{training}',
          COALESCE(profile_json->'training','{}'::jsonb) || jsonb_build_object(
            'plan',${JSON.stringify(plan)}::jsonb,'planVersion',${plan.version}::text,
            'moduleCompletions',(SELECT COALESCE(jsonb_agg(c),'[]'::jsonb) FROM jsonb_array_elements(COALESCE(profile_json->'training'->'moduleCompletions','[]'::jsonb)) c WHERE c->>'moduleId'<>${moduleId})
              || jsonb_build_array(${JSON.stringify(completion)}::jsonb)
          )),updated_at=now()
        WHERE agent_id=${agentId} AND company_id=${company}
          AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(profile_json->'training'->'moduleCompletions','[]'::jsonb)) c
            WHERE c->'evidence'->>'taskId'=${taskId} OR c->'evidence'->>'runId'=${runId})
        RETURNING profile_json`;
      if (!saved.length) return response(res, 409, { ok: false, error: "TRAINING_EVIDENCE_ALREADY_USED_OR_PROFILE_MISSING" });
      const training = saved[0].profile_json?.training || {};
      await sendAudit(sql, company, actor.id, "training_reviewer", "training.module.review.passed", "agent", agentId, { moduleId, taskId, runId, score: rubric.score, reviewerEmail: actor.email });
      return response(res, 200, { ok: true, passed: true, module: completion, rubric, progress: getTrainingProgress(training, plan) });
    }

    if (body.action === "training.assessment.review") {
      const agentId = String(body.agentId || "");
      if (!agentId) return response(res, 400, { ok: false, error: "AGENT_REQUIRED" });
      const agents = await sql`SELECT a.id,a.name,a.role,a.department,p.profile_json FROM wf_agents a
        LEFT JOIN wf_agent_profiles p ON p.agent_id=a.id AND p.company_id=a.company_id
        WHERE a.id=${agentId} AND a.company_id=${company} LIMIT 1`;
      if (!agents.length) return response(res, 404, { ok: false, error: "AGENT_NOT_FOUND" });
      const agent = agents[0], profile = agent.profile_json || {}, previous = profile.training || {};
      const plan = buildTrainingPlan(agent);
      const progress = getTrainingProgress(previous, plan);
      if (progress.completedModules !== progress.totalModules || progress.totalModules === 0)
        return response(res, 409, { ok: false, error: "ALL_MODULES_MUST_PASS_FIRST", progress });
      const moduleReviewerIds = new Set((Array.isArray(previous.moduleCompletions) ? previous.moduleCompletions : []).map(x => String(x?.reviewer?.userId || "")).filter(Boolean));
      if (moduleReviewerIds.has(actor.id))
        return response(res, 403, { ok: false, error: "FINAL_REVIEWER_MUST_BE_INDEPENDENT", message: "يجب أن يعتمد التقييم النهائي مراجع مختلف عن مراجعي الوحدات العملية." });
      const rubric = evaluateFinalAssessmentRubric(body.results);
      const finalEvaluation = evaluateTrainingAssessment(rubric.criteria.map(x => ({ id: x.id, passed: x.passed, evidence: x.evidence })));
      finalEvaluation.score = rubric.score;
      finalEvaluation.qualified = rubric.passed;
      finalEvaluation.status = rubric.passed ? "qualified" : rubric.status;
      const review = { reviewerId: actor.id, reviewerEmail: actor.email, reviewedAt: new Date().toISOString(), score: rubric.score,
        status: rubric.status, criteria: rubric.criteria.map(x => ({ id: x.id, score: x.score, evidence: x.evidence, source: x.source, passed: x.passed })) };
      if (!rubric.passed) {
        const training = { ...previous, plan, evaluation: finalEvaluation, qualificationIsSimulationOnly: true,
          assessmentReviews: [...(Array.isArray(previous.assessmentReviews) ? previous.assessmentReviews : []), review].slice(-20) };
        await sql`UPDATE wf_agent_profiles SET profile_json=jsonb_set(COALESCE(profile_json,'{}'::jsonb),'{training}',${JSON.stringify(training)}::jsonb),updated_at=now()
          WHERE agent_id=${agentId} AND company_id=${company}`;
        await sendAudit(sql, company, actor.id, "training_reviewer", "training.assessment.review.failed", "agent", agentId, { score: rubric.score, reviewerEmail: actor.email });
        return response(res, 200, { ok: true, passed: false, rubric, training, qualification: deriveQualification(training), message: "لم يجتز التقييم النهائي؛ لا يمنح التأهيل." });
      }
      const training = { ...previous, plan, evaluation: finalEvaluation, assessmentResults: rubric.criteria,
        reviewedBy: actor.id, reviewedAt: review.reviewedAt,
        reviewer: { type: "training_reviewer", userId: actor.id, email: actor.email },
        qualificationIsSimulationOnly: false, qualificationInvalidatedAt: null,
        finalReview: review };
      await sql`UPDATE wf_agent_profiles SET profile_json=jsonb_set(COALESCE(profile_json,'{}'::jsonb),'{training}',${JSON.stringify(training)}::jsonb),updated_at=now()
        WHERE agent_id=${agentId} AND company_id=${company}`;
      await sendAudit(sql, company, actor.id, "training_reviewer", "training.assessment.review.passed", "agent", agentId, { score: rubric.score, reviewerEmail: actor.email });
      return response(res, 200, { ok: true, passed: true, rubric, training, qualification: deriveQualification(training) });
    }
    return response(res, 400, { ok: false, error: "UNKNOWN_REVIEWER_ACTION" });
  } catch (error) {
    console.error("reviewer.handler.failed", { name: error?.name, code: error?.code, message: String(error?.message || "").slice(0, 180) });
    return response(res, 500, { ok: false, error: "REVIEWER_OPERATION_FAILED" });
  }
}
