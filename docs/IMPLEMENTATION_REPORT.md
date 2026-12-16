# Implementation report — branch `feat/sara-dalia-3d-world`

Date: 2026-12-16. Nothing was applied to production: no migration, no merge, no change to `main`, no real message, no OTP, no financial operation.

## Before this pass
Working: group-chat diagnostics, atomic task create, training plan + 5-criteria assessment (owner's commits up to a70a3f7), 3D world files in git.
Not done: qualification states, assignment gating, support knowledge base, integration/approval policy, task transitions, shift reports.

## Done (all with tests)
| Area | Files | Tests |
|---|---|---|
| GLB probe: real HTTP status/type/size/glTF magic per URL; only valid URLs are passed to the loader | `web/asset-probe.js`, `web/world.js` | `asset-probe.test.js` (5) |
| Qualification states + suspend/reinstate + attempt history + assignment gate | `api/_lib/qualification.js`, `server/handlers/workforce.js` | `qualification.test.js` (10), handler tests (+3) |
| OTPProvider support KB: 13 sourced facts, 12 scenarios × 6 languages, classifier, language detection, claim linter, model-draft guard | `api/_lib/otp-support-kb.js`, `server/handlers/support-draft.js` | `otp-support-kb.test.js` (9) |
| Human-approval policy (human-only decider, payload-bound, single-use, expiry) | `api/_lib/approval-policy.js` | `integration-policy.test.js` (4) |
| OTPProvider integration layer (read-only allow-list, HMAC, permissions, company match, idempotency, audit, safe errors) | `api/_lib/otp-integration.js` | `integration-policy.test.js` (6) |
| Task lifecycle transitions; record-based shift report | `api/_lib/task-states.js`, `api/_lib/shift-report.js`, handler `report.shift` | `task-shift.test.js` (3), handler tests (+3) |
| Audit document | `docs/FULL_SYSTEM_AUDIT.md` | — |

## Test results (actually run)
- `npm test` without a database: 124 pass, 14 skipped, 0 fail.
- `WF_PG=1` on a disposable local PostgreSQL 16 (`fixturetest`, never production): **138 / 138 pass, 0 skipped** (includes the 14 formerly skipped PG tests).
- GitHub Actions on 12a863e: API tests success. (Run for 2fdc438 and the audit commit: see PR #38.)
- Preview `dpl_GJt8Xkf3RHDMKH1ndLwpiQBdCMrU` (commit 2fdc438) READY: `/asset-probe.js` 200, `/world.html` 200, `/api/health` 200, `/api/workforce` GET → 405 as designed.

## Not verified (honest list)
- The original "character profile unavailable" cause was NOT reproduced; the 12–14 MB GLB could not be fetched with the available tool and there is no browser on the free plan. After opening the world page on the Preview, the log now prints per-URL status.
- Authenticated API actions (`training.overview`, `report.shift`, task gate) were tested only against fakes and real local PostgreSQL, not on the Preview, because that needs the owner's access code, which must not be shared.
- Group-chat production root cause is still unproven (see audit); needs one live message on a fresh Preview and a log read within 1 hour.
- Voice, Android rebuild, UI for qualification states and shift reports: not done.

## Needs the owner
1. Set `WORKFORCE_BRIDGE_SECRET` in both secret managers (same random value, never in chat/repo).
2. Decide on PR #118 / #37 / #114 and migrations 0023/0024 (untouched).
3. OTPProvider must expose a service-identity HTTP read API (list in `MISSING`, `otp-integration.js`) before the integration can be enabled.
4. Define refund and data-retention policy upstream; replies currently promise neither.
5. Each of the 30 employees is NOT_TRAINED, so operational tasks to them are blocked until assessed (practice tasks allowed).

## Try it
`npm test` · with a disposable DB: `WF_PG=1 PGHOST=... PGDATABASE=<name ending in test> npm run test:pg`.


## Follow-up implementation — 2026-12-16

- Added qualification management to the existing HR view: overview counts, per-agent state/reason/score/attempts/failed skills, and audited suspend/reinstate actions.
- Added a per-agent/date shift report panel using `report.shift`, including completion rate basis, late tasks, open issues, failed-run reasons, attendance, and explicit data gaps.
- Improved task controls: only valid next states are offered; completion requires human attestation plus evidence and source; queued tasks can be run in analysis-only mode.
- Closed a server-side execution gap: `task.run` now checks the assigned employee is active and qualified before creating a run. Practice tasks are marked in the same atomic creation audit record and are the only qualification-gate exception.
- Added tests for the durable practice marker and the run-time qualification gate. The API test run on `1475bd1` completed successfully. The final UI commit and its Preview are still under verification.

No production deployment, database migration, OTP, customer message, or financial operation was performed.


## Final validation update — 2026-12-16

- The GLB probe now reads only the first four response bytes through a stream reader and cancels the remaining response, avoiding a full 12–14 MB probe download before Three.js loads the model. A dedicated streaming test was added.
- API test workflow on code commit `dc5e934`: **success** (run [49802706178](https://github.com/ibrahemahmedabdo1-ai/-ai-workforce/actions/runs/49802706178)).
- Android APK build workflow on `09ce7e6`: **success** (run [49802694579](https://github.com/ibrahemahmedabdo1-ai/-ai-workforce/actions/runs/49802694579)); the later `dc5e934` change only added the streaming-probe test.
- Preview static HTTP checks returned 200 for `/`, `/world.html`, `/app.js`, `/hr.js`, `/hr.css`, and `/world.js`. Both character files returned 200 with `Content-Type: model/gltf-binary` and the `glTF` magic header.
- `GET /api/health` returned `mode: setup-required`. The branch-scoped Preview environment contains `WORKFORCE_ACCESS_CODE`, `WORKFORCE_DATABASE_URL`, and `DATABASE_URL`, but no `GEMINI_API_KEY`. I did not copy a key from another branch or read any secret value. AI task execution and Sara/Dalia model replies therefore remain blocked until the owner adds the key to this branch's Preview environment.
- Authenticated workforce actions and a live group-chat message were not exercised: no PIN was used or requested. The group-chat database-write root cause remains unproven until a real test message is sent and logs are checked immediately.
- No production deployment, database migration, merge, OTP, customer message, or financial operation was performed.
