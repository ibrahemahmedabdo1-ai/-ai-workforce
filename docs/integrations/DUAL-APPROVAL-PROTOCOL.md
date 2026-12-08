# OTPProvider dual-approval integration proposal

Status: DESIGN ONLY — connector disabled; no credentials or production access.

## Approval rule
The same immutable proposal_id and policy_hash must be separately approved by the owner in both AI Workforce and OTPProvider. Neither approval alone activates access. Rejection or revocation in either system blocks access. Any change to API origin, scopes, credential, or policy invalidates both approvals.

## Initial read-only allowlist
- Liveness/readiness checks.
- Aggregate operational status and health.
- Aggregate usage summaries without customer identifiers.
- Owner-approved reports with PII and secrets redacted.

## Explicitly denied
OTP send/verify/resend/cancel; OTP codes; customer PII and raw tickets; customer/account changes; API keys; wallets, deposits, invoices, refunds, ledger, pricing, packages; providers, routing, WhatsApp; all write operations and financial actions.

## Security requirements
- Server-to-server only, with a dedicated revocable read-only service credential.
- Never reuse staff cookies, MFA credentials, or customer API keys.
- Enforce a method/path allowlist in the API authorization layer.
- Fail closed if either approval is missing, expired, revoked, or mismatched.
- Log proposal creation, approvals, activation, reads, errors, and revocations.
- Start with synthetic staging data; production access requires separate owner approvals and security acceptance tests.

## UI requirements in both products
Show a protected approval card containing proposal ID, origin, exact scopes, denied operations, policy hash, expiry, and the state of both approvals. Only the authenticated owner can Approve, Reject, or Revoke. AI employees and Sara cannot approve.

No write-capable connector exists in this phase. WhatsApp customer sending remains disabled.
