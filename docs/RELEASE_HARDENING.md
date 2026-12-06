# Release hardening and completion gate

This branch is a pre-release hardening pass. It is not a production release.

## Changes in this branch
- API CORS is restricted to the deployed web origin and local development origins.
- OPTIONS preflight requests from unlisted origins are rejected.
- Email/password authentication uses scrypt password hashes, HttpOnly session cookies, and server-side session expiry.
- Exactly one Owner account is allowed; only Owner can create team accounts.
- Sara requires the Owner session; workforce actions enforce role gates.
- Responses remain no-store.

## Required configuration checks
- `WORKFORCE_OWNER_SETUP_TOKEN`: one-time Vercel Secret used to create the first Owner; remove it after setup.
- Apply `db/migrations/0001_authentication.sql` manually to the dedicated `ai-workforce-core` database only.
- `WORKFORCE_DATABASE_URL`: dedicated Workforce database, never OTPProvider production.
- `DATABASE_URL`: Sara database only.
- `GEMINI_API_KEY`: server-side Secret only; never expose it to browser code.
- Owner chooses the initial email/password in first-run setup; passwords must be 12–128 characters. Owner can create Admin, Operator, Support, and Viewer accounts.
- Confirm the deployed frontend origin is included in the API allowlist before testing from any custom domain.

## Known gaps — do not mark release-ready until closed
1. Add authentication rate limiting, account lockout/abuse controls, session revocation and CSRF review before public release.
2. Add request rate limiting and abuse controls for authentication and Gemini usage.
3. Add durable queue + worker for scheduled and long-running tasks; current task.run is synchronous.
4. Add retry policy, idempotency keys, lease/lock handling, and dead-letter visibility.
5. Make approvals bind to immutable action payload hashes and enforce expiry/reviewer identity; approvals currently record a decision but do not execute tools.
6. Add automated tests for tenant isolation, Sara/company database separation, authorization, CORS, and task state transitions.
7. Add operational health checks, structured redacted logs, quota handling, and backup/restore verification.
8. Complete Android release signing, session handling, notifications, and end-to-end device tests.

## Safe operating boundary
- Keep Sara's personal database separate from the company database.
- Do not connect to OTPProvider production systems or process real customer OTPs/payments.
- Agent runs remain analysis/draft-only until a separately reviewed tool gateway and explicit owner approval exist.
- Never store secrets in Git, browser storage, task descriptions, prompts, or audit details.

## Verification commands
Run in CI before merging:
- `npm ci` (if a lockfile exists)
- `node --check api/sara.js`
- `node --check api/workforce.js`

A successful build or Vercel READY status is not evidence that database, Gemini, permissions, queue, or mobile workflows are fully functional.
