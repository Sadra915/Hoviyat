# Supabase Migration Reconciliation

## Source-of-truth

The currently connected Supabase project is `ejftgzrrjttntbsapjgz`. At the last read-only inspection it was `ACTIVE_HEALTHY`.

Its live schema inventory was:
- 108 public tables; all 108 have RLS enabled
- 155 public RLS policies
- 255 public functions; 236 are SECURITY DEFINER
- 96 triggers
- 25 tables in Supabase Realtime publication
- 9 Storage buckets
- 257 rows in `supabase_migrations.schema_migrations`

The new repository contains 169 SQL migration files copied from the old HOVIYAT repository recovery snapshot. The live project reports 257 migration versions. The local filenames and the server's `version/name` records are not a one-to-one name match, so the raw difference (88) is a reconciliation gap, not proof that exactly 88 SQL files are missing.

## Safety rule

**Do not run the local migration folder against Production as a bootstrap.** The current database already contains production objects and history beyond the copied folder. Replaying a subset of migrations can fail or alter existing policies, grants and data.

Before any migration is applied:
1. Export a full schema-only dump and a separately encrypted data backup.
2. Retrieve every live migration version/name and compare it with local SQL filenames and checksums.
3. Identify equivalent migrations whose filename differs, duplicate migrations, migrations that were applied manually, and missing source files.
4. Review every DDL, RLS policy, SECURITY DEFINER function and GRANT in order.
5. Apply only additive, reviewed migrations to a disposable staging project first.
6. Run RLS role probes, RPC contract tests, storage ownership tests, Realtime authorization tests and a rollback drill.
7. Only then create a reviewed production change plan.

## Current imported snapshot

- `supabase/migrations/`: 169 SQL files from the previous HOVIYAT recovery branch.
- `supabase/functions/`: source for 10 currently active Edge Functions.
- Production data and production schema have not been modified by this repository bootstrap.

## Production project identifiers

The Supabase project reference is stored here as project metadata. Runtime configuration must use a public URL and publishable client key only. Service-role keys, JWT signing secrets, encryption keys, VAPID private keys and TURN credentials must remain in Supabase Secrets.
