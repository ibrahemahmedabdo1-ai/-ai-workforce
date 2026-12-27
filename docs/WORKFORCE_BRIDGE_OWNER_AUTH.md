# OTPProvider Workforce bridge — owner authentication

## Server-only configuration (AI Workforce / Vercel)
- `WORKFORCE_BRIDGE_SECRET`: same high-entropy secret as OTPProvider's `WORKFORCE_BRIDGE_SECRET`.
- `WORKFORCE_OWNER_USER_ID`: immutable UUID of the active AI Workforce owner account. It is checked against `wf_users` and the active owner membership in `Code Empire` and an active `OTPProvider` project (`proj-otpprovider`).
- `WORKFORCE_OWNER_TOTP_SECRET`: Base32 TOTP seed enrolled in the owner's authenticator app. Keep server-only; never expose it to browser code.
- `OTPPROVIDER_API_BASE_URL`: origin of the OTPProvider API service (not the admin website).
- Existing `WORKFORCE_ACCESS_CODE` and `WORKFORCE_DATABASE_URL`.

The shared access PIN grants access to the application only. It is not sufficient to approve a bridge request. Every approve/reject decision requires a fresh six-digit TOTP code, a configured immutable owner UUID, an active owner row and active owner membership. The server signs the request with HMAC-SHA256; no secret or TOTP seed is sent to the browser.

## UI and audit
The dedicated Workforce Bridge view lists pending aggregate-status requests. The owner must enter a current authenticator code for each decision. The Workforce audit event records owner UUID, decision, request UUID and timestamp. OTPProvider independently checks that the signed actor UUID equals its configured `WORKFORCE_OWNER_USER_ID`.

## Fail-closed behavior
If any required server variable is missing, the owner row/membership does not match, TOTP is invalid, or OTPProvider rejects the signature, no decision is accepted. This feature does not issue credentials, create a database LOGIN, or enable read access. Customer OTP delivery and financial actions are out of scope and remain unchanged.

## Verification
Run `npm test` for TOTP/signature unit tests. OTPProvider's real PostgreSQL lifecycle tests remain separately gated by its disposable test database configuration. A cross-system production test and configuration review are required before deployment.
