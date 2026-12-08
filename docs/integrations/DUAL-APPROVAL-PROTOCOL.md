# OTPProvider dual-approval integration proposal

Status: REQUESTED / DISABLED / NO CONNECTOR ACCESS.

## Required approval flow
The integration is a two-party owner approval, not an AI-agent approval:
- AI Workforce approval inbox: owner must approve the exact proposal and scope.
- OTPProvider admin approval inbox: owner must separately approve the same proposal and scope.
- Both approvals must refer to the same immutable proposal_id and policy_hash.
- Connector remains disabled until both approvals are recorded by authenticated owner sessions.
- Any scope, API origin, credential, or policy change invalidates both approvals and creates a new proposal.
- Rejection in either system blocks activation. Expired or revoked approval also blocks it.

## Initial scope (read-only only)
Allowed: liveness/readiness, aggregate operational status, aggregate health and usage summaries, and owner-approved non-PII reports.
Denied: OTP send/verify/resend/cancel; OTP codes; customer PII/raw tickets; customer/account mutations; API keys; wallets, deposits, invoices, refunds, ledger, prices, packages; provider/routing/WhatsApp changes; payment approval; any write method.

## Security invariants
- Server-to-server only; no browser or Android secret.
- Dedicated revocable read-only credential, never a staff cookie, MFA token, or customer API key.
- Fail closed: missing either approval, expired token, unknown host, scope mismatch, or API error means disabled.
- Enforce method/path allowlist at the connector and OTPProvider API, not just in prompts.
- Redact PII and secrets before model context.
- Audit proposal creation, both approvals, activation, reads, failures, and revocation.
- Approval buttons require fresh authenticated owner session and CSRF protection.
- No auto-activation on a single approval.

## UI requirements
Both products must show an in-app approval card with proposal ID, requesting system, target system, API origin, exact read scopes, explicit denied operations, expiry, policy hash, and status of each approval. Actions: Approve, Reject, Revoke. Show who approved and when. Sara and AI employees cannot approve for the owner.

## Activation state machine
draft -> pending_workforce_approval + pending_otpprovider_approval -> approved_by_both -> verified_read_only -> enabled_read_only.
Any reject -> rejected. Any scope change -> new draft. Any revocation -> disabled.
No write-capable state exists in this phase.

## Operational safeguards
- Start in staging with synthetic data.
- Do not connect production data until owner has approved both inbox cards and health checks plus scope enforcement have passed.
- Keep WhatsApp customer sending disabled until the separate delivery-receipt-to-ledger proof is complete.
- The integration must never change wallet balances or create financial records.

## Important
This file is a specification only. It does not create a credential, activate a connector, or send any OTP.
