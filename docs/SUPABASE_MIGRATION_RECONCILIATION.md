# Supabase Migration and Live Schema Reconciliation

## Source of truth

Connected project: ejftgzrrjttntbsapjgz
Read-only project state: ACTIVE_HEALTHY
PostgreSQL version: 17.12

Live inventory queried on 2026-12-31:
- 108 public tables; 108/108 have RLS enabled
- 155 public RLS policies
- 255 public functions; 236 use SECURITY DEFINER
- 69 non-internal triggers in public; 84 non-internal triggers across all inspected schemas
- 25 tables in the Supabase Realtime publication
- 9 Storage buckets
- 10 active Edge Functions
- 257 rows in supabase_migrations.schema_migrations; latest observed version 20261230200219

The older README value of 96 triggers does not match the current pg_trigger inventory. The current query counted 84 non-internal triggers in total (69 public, 15 across auth/cron/realtime/storage).

## Migration file gap

The new repository contains 169 SQL migration files copied from the previous HOVIYAT recovery snapshot. The live project reports 257 migration versions. The raw difference is 88, but this is not proof that exactly 88 SQL files are missing: local filenames and server version/name records are not a one-to-one name match. Reconcile every migration version, source filename and checksum before proposing any DDL.

## Supabase Advisor snapshot

Security Advisor:
- 194 SECURITY DEFINER functions are executable by the authenticated role.
- 22 RLS-enabled tables have no policies; findings include both private schema tables and public schema tables.
- Leaked-password protection is disabled.

Performance Advisor:
- 64 unused-index notices.

Health Advisor:
- No lints returned.

These findings are not automatically exploitable vulnerabilities. SECURITY DEFINER functions may contain their own authorization checks, and no-policy tables may intentionally be service-role-only. Nevertheless, review the grant surface, auth.uid()/admin predicates, fixed search_path, and data ownership for every function/table before release. Do not remove indexes solely because they appear unused in one observation window.

Remediation references:
- [SECURITY DEFINER execute grants](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
- [RLS enabled without policies](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)
- [Leaked password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)
- [Unused indexes](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index)

## Production safety rule

**Do not run the local migration folder against Production as a bootstrap.** The current database already contains production objects and history beyond the copied folder. Replaying a subset of migrations can fail or alter existing policies, grants and data.

Before applying any migration:
1. Export a full schema-only dump and a separately encrypted data backup.
2. Retrieve every live migration version/name and compare it with local SQL filenames and checksums.
3. Identify equivalent migrations whose filename differs, duplicates, migrations applied manually, and missing source files.
4. Review every DDL, RLS policy, SECURITY DEFINER function and GRANT in order.
5. Apply only additive, reviewed migrations to a disposable staging project first.
6. Run RLS role probes, RPC contract tests, Storage ownership tests, Realtime authorization tests and a rollback drill.
7. Only then create a reviewed production change plan.

## Imported source snapshot

- supabase/migrations/: 169 SQL files from the previous HOVIYAT recovery branch.
- supabase/functions/: source for 10 currently active Edge Functions.
- Production data and production schema have not been modified by this repository bootstrap.

## Secrets policy

Runtime configuration may use the public project URL and publishable/anon key only. Service-role keys, JWT signing secrets, encryption keys, VAPID private keys and TURN credentials must remain in Supabase Secrets. Private E2EE keys and user tokens must never enter Git, browser bundles or the APK.
