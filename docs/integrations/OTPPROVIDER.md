# OTPProvider integration readiness

Status: PREPARATION ONLY — NOT CONNECTED, NOT AUTHORIZED FOR LIVE OPERATIONS.

This document defines the first-company integration boundary for Code Empire / AI Workforce. The initial company workspace is `otpprovider`. The integration must remain disabled until the API origin, credentials, environment, and read-only access have been independently verified.

## Verified source constraints

The OTPProvider repository's current API contract identifies itself as sandbox-only. Developer API keys use the `otp_test_` prefix; live sending is not enabled by that contract. The Vercel project `otpprovider-launch-api` has the verified project domain `https://otpprovider-launch-api.vercel.app` and its latest recorded deployment is READY, but the health endpoints were not verified from this integration check. The deployment guide describes a separately hosted NestJS API and says the API is not intended to run as a Vercel serverless function. The go-live checklist says customer WhatsApp sending remains blocked, and that Email OTP still requires a full production delivery-and-ledger acceptance test.

The documented API includes:
- Public health: `GET /health/live`, `GET /health/ready`.
- Developer-key endpoints: `GET /v1/balance`, `GET /v1/usage`, and sandbox OTP operations.
- Staff endpoints: session-cookie or bearer-session authentication; staff access may require completed MFA.
- Admin stats and ticket/support routes are role-protected.

The AI Workforce API currently authenticates its own owner and reads its own Neon workforce database. It does not yet implement a verified OTPProvider service-to-service connector. The company ID `otpprovider` is the default company context in the workforce API, but this alone does not connect it to OTPProvider's operational systems.

## Phase 1 — safe read-only connection

Default mode: `disabled`. After the API host and a dedicated read-only credential are verified, enable only:
1. API liveness/readiness checks.
2. Aggregate account health and usage summaries that contain no customer identifiers.
3. Admin-approved operational status summaries that can be exposed through a dedicated read-only service endpoint.

Suggested server-side environment variables (never expose to browser, Android, prompts, logs, or Git):
- `OTPPROVIDER_API_BASE_URL` — candidate verified Vercel project origin: `https://otpprovider-launch-api.vercel.app`; use only after `/health/live` and `/health/ready` return the expected responses.
- `OTPPROVIDER_INTEGRATION_TOKEN` — dedicated, revocable, read-only service token; do not reuse a human staff session or a customer developer key.
- `OTPPROVIDER_INTEGRATION_MODE` — keep `disabled` until acceptance checks pass; then `read_only`.

No secret values belong in this document or source control.

## Prohibited until separately approved and implemented

AI employees and Sara must not:
- send, verify, resend, or cancel customer OTPs;
- read or export OTP codes, phone numbers, customer emails, customer messages, or raw tickets;
- create or modify customers, users, organizations, API keys, wallet balances, deposits, invoices, refunds, ledger entries, prices, packages, providers, routing rules, or WhatsApp settings;
- approve payments, enable live channels, or change security settings;
- use a human admin cookie, bearer session, MFA code, or Super Admin credential as an automation credential.

The existing analysis/review workflow remains the only allowed behavior for operational tasks: produce summaries, drafts, checklists, and proposed actions for the owner to review. No external side effect is allowed.

## Phase 2 — reviewed operations

Before any write-capable connector exists:
1. OTPProvider must expose a dedicated service-to-service API with explicit scopes, audit logging, rate limits, revocation, and idempotency.
2. A human owner must approve each permitted action class.
3. Sensitive fields must be redacted before data reaches a model.
4. A staging tenant and test fixtures must be used; never test against live customer or billing records.
5. Tests must prove role boundaries, tenant isolation, replay protection, audit records, and fail-closed behavior.
6. OTP delivery and billing must remain independently reconciled. WhatsApp customer sending stays disabled unless its separate receipt-to-ledger proof is complete.

## Acceptance checklist

- [ ] Confirm the API origin from the active deployment, not from a guessed hostname.
- [ ] Confirm `/health/live` and `/health/ready` on that origin.
- [ ] Create a dedicated read-only service credential in OTPProvider; do not use a personal staff login.
- [ ] Store credentials only as encrypted server-side Preview environment variables.
- [ ] Keep Preview connected to isolated test data; do not point it at production databases.
- [ ] Verify the integration cannot call write endpoints.
- [ ] Verify no customer PII, OTP values, payment data, or secrets are passed to Gemini.
- [ ] Obtain owner approval before enabling even read-only production access.
- [ ] Obtain separate explicit approval before any write-capable action is developed or enabled.

## Current decision

Keep the connector disabled. Prepare the OTPProvider company workspace, role assignments, operational task templates, and review-only reporting inside AI Workforce. Do not claim that employees are operating OTPProvider systems until the above checks pass.
