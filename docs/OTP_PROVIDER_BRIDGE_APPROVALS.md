# OTPProvider bridge owner approval

This is a fail-closed owner approval callback, not an active data integration.

## Environment
- `WORKFORCE_BRIDGE_SECRET`: same high-entropy secret as OTPProvider `WORKFORCE_BRIDGE_SECRET`.
- `OTP_PROVIDER_BRIDGE_CALLBACK_URL`: `https://otpprovider.com` (origin only; callback path is fixed in code).

Set both in the hosting secret manager. Do not commit secrets.

## Action
The owner-authenticated `POST /api/workforce` action `bridge.owner.decision` accepts `requestId` and `decision` (`approve` or `reject`). It sends an HMAC-SHA256 signed callback to OTPProvider and records the Workforce approval only after the callback succeeds.

A successful response explicitly returns `credentialIssued=false`. This change does not read OTPProvider production data, issue credentials, execute tasks against OTPProvider, or enable customer/financial/OTP actions. Those capabilities require a separately reviewed, read-only data plane and further approval.
