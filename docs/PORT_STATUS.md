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

## Latest CI validation — 2026-12-31

Working branch: `rebuild/source-import-audit-2026-12-31`
Commit: `c98e61d741c369cfb7ad6a70aff09a80a5c32bbf`
Workflow run #46: https://github.com/Sadra915/Hoviyat/actions/runs/52973814048
Conclusion: **success**

Verified in that run:
- fail-closed dispatch/source patch audit passed;
- 356 declared Bridge methods have corresponding method declarations;
- Story RLS migration contract passed;
- Secret Chat public-key validation contract passed;
- authenticated device bootstrap probe passed and the temporary account was deleted;
- 13 Vitest files / 100 tests passed;
- `tsc --noEmit` passed;
- Vite production build passed in 21.25 seconds;
- 3,979 public assets (36,772,696 bytes) were restored;
- emitted HOVIYAT identity/manifest/asset verifier passed;
- Chromium startup plus authenticated profile RPC smoke test passed.

Chromium reached `ui-mounted` at 4,485 ms from the boot-event timeline, with empty startup/bootstrap failure fields and a privacy-safe profile RPC response. This is a CI browser test, not a physical Android device benchmark.

The workflow ran on the isolated rebuild branch. Pages publication and production deployment were intentionally skipped because the branch is not `main`.

## Remaining release blockers

1. Port or explicitly classify the 687 manager-method pairs without Bridge coverage; prioritize messages/media, Stories, stickers/animated emoji, wallet/economy, profile/user search and community/group/channel administration.
2. Complete semantic, role-aware end-to-end tests for the 273 explicitly routed pairs; static Bridge allowlisting does not establish feature parity.
3. Review all 194 exposed SECURITY DEFINER grants and the function bodies/authorization call paths. Review the 22 RLS/no-policy tables and Edge Function, Storage and Realtime authorization.
4. Reconcile all 169 local migrations against 257 live migration versions before any production migration. Never bootstrap production by replaying the local folder.
5. Import the verified ZIP source tree and APK binaries into the destination through a binary-capable Git or Release upload path; these source binaries are still outstanding.
6. Complete two-account browser tests, Android APK build/signing, and physical-device regression before claiming release readiness.

## Security and protocol limits

The Secret Chat adapter currently uses P-256 ECDH, HKDF and AES-GCM with manual fingerprint trust. It is not complete Signal Protocol / Double Ratchet and must not be marketed as independently audited end-to-end encryption. Never place service-role credentials, JWT signing secrets, VAPID private keys, TURN credentials or private E2EE keys in the browser, APK or repository.

## CI regression fixes retained

The first CI failure came from regression fixtures that were present only in the pinned previous HOVIYAT snapshot. The isolated branch initializes the exact pinned submodule and reads a fallback only when a file is missing locally. The Story RLS snapshot was restored to `docs/`. The Secret Chat audit uses the same pinned fallback for its legacy PWA files.

The next failures were stale static-test assumptions: the Pages smoke-test step had been renamed in the workflow, and the dist verifier did not strip the new `/Hoviyat/` GitHub Pages base path. The assertion now matches the actual smoke-test step; the verifier derives the base path from the built Vite entry and normalizes JS/CSS/manifest/icon paths. All of these checks passed in workflow run #46. No test was disabled to obtain the successful run.
