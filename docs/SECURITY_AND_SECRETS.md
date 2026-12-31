# Security and Secrets

## Production posture observed

The live Supabase project was inspected read-only. All 108 public tables had Row Level Security enabled; 155 policies and 255 public functions were present. 236 public functions use SECURITY DEFINER. This inventory is not a security certification; every RPC and function still needs authorization and data-flow review.

## Never commit

Do not copy or commit:
- `SUPABASE_SERVICE_ROLE_KEY`;
- JWT signing secrets;
- webhook signing secrets;
- VAPID private keys;
- TURN shared secrets or credentials;
- private E2EE identity or session keys;
- user access/refresh tokens;
- database passwords or direct connection credentials.

The Edge Function source uses `Deno.env.get(...)` so values are supplied at runtime by Supabase Secrets.

## Client configuration

Only the Supabase project URL and the publishable/anon client key belong in a browser build. Client-side RLS remains mandatory. A publishable key is not a substitute for user authorization.

## Secret Chat

The currently imported Secret Chat adapter is not to be described as fully equivalent to Signal Protocol or independently audited E2EE. Before any release claim, verify:
- standard, reviewed key agreement and authenticated key confirmation;
- identity-key pinning / safety-number verification;
- forward secrecy and post-compromise recovery properties;
- per-message nonces, AEAD authentication and replay handling;
- device changes and key rotation;
- ciphertext-only persistence, safe key storage, expiry and deletion semantics;
- multi-device behavior and security tests.

No production cryptographic keys are transferred into this repository.
