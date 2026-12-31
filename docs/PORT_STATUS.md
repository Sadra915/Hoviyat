# HOVIYAT Port Status

## Current repository state

- 56 adapter/manager and adapter-test files are present under telegram-webk/adapter/.
- The upstream Web K source is pinned to commit 9d427e76a688569596e495ab43873bf05513c45e.
- The previous HOVIYAT repository is retained as a pinned reference submodule at commit 59c674caedb7c1a0d6dc2ae737a4eab58ccdf6c2.
- 169 local SQL migration files and source for all 10 active Supabase Edge Functions are present.
- The uploaded ZIP and APK were integrity-checked, but the complete ZIP and APK binaries are not yet committed as Git blobs or attached to a GitHub Release.

## Manager inventory — 2026-12-31

The pinned-source audit scanned 4,414 upstream source files and identified 62 manager objects with 960 distinct manager-method pairs referenced by the UI.

| Static inventory | Count |
|---|---:|
| UI-referenced manager-method pairs | 960 |
| Explicitly covered by the HOVIYAT Bridge allowlists/routes | 273 |
| Not explicitly covered by the Bridge | 687 |
| Unsupported distinct pairs referenced from component/page UI files | 546 |
| UI call-sites to those unsupported pairs | 1,005 |
| Explicit Bridge coverage ratio | 28.4% |
| Remaining without an explicit Bridge route | 71.6% |

This is a static routing inventory, not semantic or end-to-end completion. An allowlisted pair is not considered fully ported until its adapter implementation, server-side authorization, database/storage/realtime mapping, error behavior and user-visible UI flow have been tested.

The separate adapter declaration inventory contains 356 declared Bridge methods. A read-through of the current source files found corresponding method declarations for all 356; however, the workflow's formal method-coverage test was skipped in run #40 because the earlier patch-audit step failed. This declaration count must not be interpreted as 356 fully working product features.

### Highest-priority unsupported UI surfaces

The audit counted unsupported UI call-sites, not distinct method counts:

- appMessagesManager: 196 call-sites
- appStoriesManager: 79
- appStickersManager: 67
- appUsersManager: 61
- appWalletManager: 52
- appProfileManager: 51
- appCommunitiesManager: 38
- dialogsStorage: 37
- passwordManager: 34
- apiManager: 31

The most urgent porting tracks are message lifecycle and media, stories, sticker/animated emoji retrieval, wallet/economy, user/profile search, and community/group/channel administration. Calls, business features, bots, polls, mini-app capabilities and settings also require explicit classification and routing.

## Supabase production snapshot — read-only

Project ejftgzrrjttntbsapjgz reported ACTIVE_HEALTHY on PostgreSQL 17.

- 108 public tables; all 108 have RLS enabled
- 155 public RLS policies
- 255 public functions; 236 are SECURITY DEFINER
- 84 non-internal triggers across schemas; 69 are in public
- 25 tables in Supabase Realtime publication
- 9 Storage buckets
- 10 active Edge Functions
- 257 migration versions in the live history

Supabase Advisors reported 194 SECURITY DEFINER functions executable by authenticated, 22 RLS-enabled tables with no policies, and leaked-password protection disabled. The performance advisor listed 64 unused indexes; the health advisor returned no lints. These are review findings, not proof that each object is exploitable or safe. Review each function's grants, authorization predicates and search_path before making changes. Do not drop indexes based only on the unused-index advisory.

## Release blockers

1. Run the fixed regression audit, then manager coverage tests, RLS tests, Secret Chat contract tests, adapter Vitest, TypeScript, Vite production build and Chromium startup smoke.
2. Port the 687 pairs without explicit Bridge coverage, prioritizing the unsupported UI surfaces above.
3. Test the 273 explicitly routed pairs end-to-end; Bridge allowlisting alone does not establish semantic parity.
4. Audit all 194 exposed SECURITY DEFINER functions and the no-policy RLS tables; verify admin checks, role grants and data ownership.
5. Reconcile all 169 local migration files against 257 live migration versions before any production migration. Never bootstrap production by replaying the local folder.
6. Import the verified ZIP source tree and keep the APK as a reference/release asset. The binary uploads are still outstanding.
7. Complete two-account browser tests, Android build/signing and a physical-device test before claiming release readiness.

## Security and protocol limits

The Secret Chat adapter currently uses P-256 ECDH, HKDF and AES-GCM with manual fingerprint trust. It is not complete Signal Protocol / Double Ratchet and must not be marketed as independently audited end-to-end encryption. Never place service-role credentials, JWT signing secrets, VAPID private keys, TURN credentials or private E2EE keys in the browser, APK or repository.

## Workflow issue identified

Run #40 on main completed the source fetch, HOVIYAT patch and manager inventory, then failed in patch-audit because the test expected nine legacy-root files in the new repository's partial archive. All nine exist in the pinned previous-repository submodule. The build workflow is updated to initialize only that submodule and the test now reads the pinned fallback when a file is absent from the new archive. The rebuild branch is included in push triggers so this fix can be validated independently of production Pages deployment.
