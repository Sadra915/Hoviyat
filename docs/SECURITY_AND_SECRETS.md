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

## Supabase Advisor triage detail — 2026-12-31

The live Advisor snapshot reported:
- 194 SECURITY DEFINER functions executable by `authenticated`;
- 22 RLS-enabled tables with no row policies;
- leaked-password protection disabled;
- 64 unused-index notices from the performance advisor;
- no health-advisor lints.

Additional read-only SQL inspection of the same snapshot found:
- all 194 exposed SECURITY DEFINER functions had a function-level `search_path` configuration;
- 173 referenced `auth.uid()`;
- 34 functions were named `admin_*`; 33 contained a direct admin-helper predicate in their body. The remaining `admin_revoke_session` used an explicit enabled superadmin allowlist check and rejected self-session revocation;
- all 22 RLS/no-policy tables denied direct SELECT/INSERT/UPDATE/DELETE grants to both `anon` and `authenticated` in the checked privilege snapshot.

These counts are triage evidence, not a certification of all authorization paths. A function can delegate authorization to another helper; review transitive calls, grants, fixed search_path, dynamic SQL, ownership and data access for each RPC before release. Tables without direct grants may still be reachable through a SECURITY DEFINER function or Edge Function, so review those entrypoints separately. Do not remove indexes solely from the unused-index advisory.

No production DDL, RLS policy, function grant or data was changed during this audit.
