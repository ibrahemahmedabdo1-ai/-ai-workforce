# Full system audit — AI Workforce (branch `feat/sara-dalia-3d-world`)

Status words: Working / Partial / Broken / Missing / Needs Verification. Priority: P0 security-or-data / P1 core / P2 important / P3 cosmetic.
Evidence column cites what was actually run. "Needs Verification" means no live proof was obtained in this session.

| System | Status | What works | Gaps | Pri | Action taken / next |
|---|---|---|---|---|---|
| Companies / projects / isolation | Partial | Every handler query filters by `company_id`; membership check per request (tests: 403 without membership, 400 for another company's agent) | No automated cross-company test for knowledge/files/memory handlers | P1 | Existing tests kept; add isolation tests for knowledge + reports (open) |
| Employees (30 agents/profiles in DB) | Working | CRUD, profiles, photos (22 DB photos; initials placeholder for 4 without) | No safe disable/delete flow verified | P2 | open |
| Training & qualification | Partial → UI added | Plan, 5-criteria assessment, all five states, attempt history, audited suspend/reinstate, overview endpoint; supervisor UI now lists status, score, attempts, failed skills and suspension controls | No task-type skill matrix; assessment evidence still requires human review and Preview smoke test | P1 | `api/_lib/qualification.js`, `web/hr.js`, `web/hr.css` |
| Task assignment gate | Working (new) | Operational task to an unqualified employee → 409 `EMPLOYEE_NOT_QUALIFIED`; `practice:true` is the only exception | Existing 30 agents are NOT_TRAINED, so operational assignment is blocked until each is assessed (intended) | P1 | tests in `workforce-handler.test.js` |
| Task lifecycle | Improved | Allowed transitions are now shown in UI; completion requires human attestation + evidence/source; queued tasks have analysis-only run control; qualification is rechecked at run time; practice flag is stored in the atomic audit record | No dedicated attempt-log table; authenticated UI smoke test still needed | P1 | `api/_lib/task-states.js`, `api/_lib/task-create.js`, `server/handlers/workforce.js`, `web/app.js` |
| Chat (individual / Sara / group) | Partial | Group chat: precise failure phases, atomic duplicate-safe save, history reload, 22 tests (15 fake-SQL, 7 real PostgreSQL) | **Root cause of the production "save failed" not proven**: logs showed connection-level failures (`NeonDbError` without SQLSTATE); suspect the branch-scoped preview `DATABASE_URL` pointing at the wrong target. Needs one live message on a fresh Preview + log read within 1 h | P0 | diagnostics shipped; verification open |
| Sara / Dalia 3D world | Needs Verification | GLB files exist in git, valid glTF 2.0 (12.9 MB / 14.0 MB); static root = `web/` so `/assets/characters/*.glb` is the correct path; loader now **probes each URL and reports real HTTP status / type / size / glTF magic** and tries only valid ones; per-character failure isolation; "loaded" only after real load | The original "profile file unavailable" cause was not reproduced from here (binary too large for the Vercel fetch tool; no browser on the free plan). The new probe message will state the exact cause (404 / HTML fallback / network) when it happens | P1 | `web/asset-probe.js` + 5 tests |
| Sara coordinator | Partial | Chat, approval proposals (`sara-approval`) | Task decomposition/assignment/monitoring is not automated; Sara cannot bypass approvals (policy module) | P2 | policy added; orchestration open |
| Memory / files | Partial | Knowledge upload (2 MB cap, type allowlist), company/project/agent scoping in queries | No semantic search; deletion has no approval | P2 | open |
| Voice | Needs Verification | — | No test coverage | P3 | open |
| Approvals / security | Partial → improved | Approval rows, owner-only decide, no external execution; **new policy module**: sensitive-action list, human-only decider, payload-bound single-use approvals | Policy not yet wired to a real executor because nothing external executes (analysis_only) | P0 | `api/_lib/approval-policy.js` (4 tests) |
| OTPProvider support knowledge | Working (new) | 13 sourced facts, 12 scenarios × 6 languages, classifier, language detector, claim linter; existing draft endpoint now post-checks model output and falls back to the KB draft when it claims delivery/refund/credit/fix or invents an id | KB is static text; refund/retention policy is *undefined upstream*, so replies never promise it | P1 | `api/_lib/otp-support-kb.js` (9 tests) |
| OTPProvider integration | Partial (policy layer only) | Allow-listed read-only operations, HMAC signing, per-employee permission + qualification, company match, idempotency, audit hook, safe errors, `NOT_CONFIGURED` by default | **No HTTP API exists on the OTPProvider side for this.** Missing list is in `MISSING` of `otp-integration.js`. Migrations 0023/0024 and PRs #118/#37 are NOT applied/merged; `WORKFORCE_BRIDGE_SECRET` not set | P1 | `api/_lib/otp-integration.js` (6 tests) |
| Support ticket flow | Partial | Draft generation (draft-only, human review flag) | No ticket store/status/response-time metrics inside Workforce; no send channel (intentionally) | P1 | open — needs the OTPProvider ticket API |
| Shifts / attendance / reports | Partial → UI added | Weekly shifts and attendance controls exist; `report.shift` computes counts, late tasks, issues, failure reasons and data gaps from stored rows; new per-employee/date report UI | No automatic start/end-of-shift generation; live authenticated report request not yet tested | P2 | `api/_lib/shift-report.js`, `web/app.js`, `web/hr.js` |
| Runs / models | Working | 38 runs (30 completed, 8 failed: provider timeouts/busy, 1 duplicate stopped) | No cost cap table | P2 | open |
| Database | Working | Schema inspected live (read-only); constraints noted | No migration was created or applied | P0 | none needed |
| Tests / CI | Working | 124 pass + 14 PG tests pass on a real local PostgreSQL 16 (`WF_PG=1`); CI runs both | — | — | — |
| Android | Needs Verification | APK built earlier on another branch | Not rebuilt in this pass | P3 | open |


## Follow-up UI and execution hardening (2026-12-16)

- Added supervisor-facing qualification overview to the existing HR page, including state counts, score, attempt count, failed skills, suspend and reinstate controls.
- Added a per-employee/date shift report UI. It renders only records returned by `report.shift` and explicitly lists missing attendance/report/run data.
- Task UI now exposes only allowed next states, a run-analysis action for queued tasks, and a completion review form that submits human attestation plus evidence/source.
- Added an explicit practice-task checkbox. Practice intent is persisted in the same atomic task-created audit event; task execution rechecks qualification and active employee status before creating a run.
- Backend test run on `1475bd1` passed; UI syntax and the latest Preview build are being checked on the current head before claiming completion.
