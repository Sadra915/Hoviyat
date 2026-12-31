# Source and infrastructure audit — 2026-12-31

## Input artifact integrity

The user-provided files were read from the active upload mount and validated.

| Artifact | Size | Inventory / integrity |
|---|---:|---|
| HOVIYAT_TELEGRAM_WEBK_ADAPTER_PROGRESS_2026-12-25.zip | 69,698,694 bytes | ZIP CRC passed; 11,263 regular files; 169,316,382 uncompressed bytes |
| HOVIYAT_Telegram_WebK_Preview.apk | 60,915,332 bytes | Readable ZIP-based APK; 6,009 entries; AndroidManifest.xml present; 672 source maps |

SHA-256:
- ZIP: 44fdbfba2bad7c6a74eb401066e8394472f73dd96c0ce20c7413b3d60188a26b
- APK: 07e10608902975cc0133177a5eecdeb309f973ef571077ad29bf9a54df7adb31

ZIP composition:
- telegram-web-k/: 11,150 regular files
- hoviyat-original/: 82 regular files
- docs/: 25 regular files
- scripts/: 1 regular file
- remaining root metadata/workflow/checksum/environment files

The CRC validation passed. The original source includes upstream GPL-3.0-only material; preserve its LICENSE and copyright/attribution notices. Product-facing names/logos can be HOVIYAT, but technical protocol identifiers and legally required attribution must not be blindly deleted.

## APK limits

The APK is a useful secondary source for bundle/assets and source-map recovery. It is identified by its own build metadata as a visual preview, with the HOVIYAT backend not active. The APK has not been rebuilt or signed as a release candidate. AndroidManifest.xml and archive entries were confirmed, but a full decoded Android manifest inspection was not available in this environment.

## Destination repository

Repository: Sadra915/Hoviyat
Working branch: rebuild/source-import-audit-2026-12-31

The destination repository is an independent integration workspace. It pins:
- Telegram Web K source: 9d427e76a688569596e495ab43873bf05513c45e
- previous HOVIYAT repository snapshot: 59c674caedb7c1a0d6dc2ae737a4eab58ccdf6c2

The repo currently contains 56 adapter/manager and test files, 169 local migration files, 10 Edge Function sources, build/patch/test scripts and logo assets. The upstream Web K source is fetched by CI from its pinned commit; its source tree is not duplicated as ordinary files under telegram-webk/. The uploaded 69.7 MB ZIP and 60.9 MB APK were verified locally but have not been uploaded as Git blobs or release assets. Repository size therefore must not be mistaken for the full input archive size.

## Current manager-method inventory

The pinned upstream audit completed on 2026-12-31:
- 4,414 source files scanned
- 62 manager objects discovered
- 960 distinct manager-method pairs referenced by the UI
- 273 pairs explicitly covered by the HOVIYAT manager Bridge allowlists/routes
- 687 pairs with no explicit Bridge coverage
- 546 unsupported pairs are referenced by components/pages
- 1,005 UI call-sites reference those unsupported pairs

Static Bridge coverage is 273 / 960 = 28.4%; 71.6% of the discovered contracts have no explicit Bridge route. This is not a functional completion percentage. Every allowlisted pair still requires semantic review and UI/backend tests. The older 2025-12-25 handoff reported 973 pairs and 0/973 connected; the count differs because the current pinned source revision and extraction method differ. Do not treat those baselines as identical.

The current adapter Bridge has 356 declared method contracts. A source-level check found a corresponding method declaration for all 356. The formal CI method coverage test did not run in workflow run #40 because the previous regression audit failed first. Declaration presence alone does not establish runtime correctness.

Largest unsupported UI call-site surfaces:
- appMessagesManager: 196
- appStoriesManager: 79
- appStickersManager: 67
- appUsersManager: 61
- appWalletManager: 52
- appProfileManager: 51
- appCommunitiesManager: 38
- dialogsStorage: 37
- passwordManager: 34
- apiManager: 31

## Supabase live backend — read-only inspection

Project: ejftgzrrjttntbsapjgz
State: ACTIVE_HEALTHY
PostgreSQL: 17.12

Live inventory:
- 108 public tables, all 108 with RLS enabled
- 155 public RLS policies
- 255 public functions; 236 SECURITY DEFINER
- 84 non-internal triggers across schemas; 69 in public
- 25 Realtime publication tables
- 9 Storage buckets
- 10 active Edge Functions
- 257 recorded migration versions; latest observed version 20261230200219

Supabase Advisor snapshot:
- Security: 194 SECURITY DEFINER functions executable by authenticated; 22 RLS-enabled tables without policies; leaked-password protection disabled.
- Performance: 64 unused-index notices.
- Health: no lints.

Advisor notices are triage signals. SECURITY DEFINER exposure requires per-function review of execute grants, auth checks, admin predicates and search_path; no-policy tables require privilege/RLS review. An unused-index notice is not sufficient reason to drop an index. No production schema, migration, function or data was changed during this audit.

## CI failure analysis and corrective change

Workflow run #40 on main (2026-12-31) successfully:
1. checked out the repository;
2. set up Node and pnpm;
3. fetched the pinned Web K source;
4. applied the HOVIYAT patch;
5. generated the manager inventory.

It failed at the fail-closed dispatch regression test because the test expected these nine files at archive/legacy-root-pwa paths, while the new repository only contains a partial archive:
- js/groups.js
- js/channels.js
- js/app.js
- js/ui.js
- css/style.css
- dist-app/js/ui.js
- dist-app/css/style.css
- js/security.js
- dist-app/js/security.js

All nine files are present in the pinned previous-repository snapshot submodule at commit 59c674caedb7c1a0d6dc2ae737a4eab58ccdf6c2. The workflow now initializes only that submodule before running the audit; the audit prefers a local archive file and falls back to the pinned submodule if needed. The workflow now also listens to rebuild/** pushes so the isolated branch can run validation without publishing Pages.

The subsequent isolated-branch runs fixed the fixture and stale-label assumptions. Run #46 (commit `c98e61d741c369cfb7ad6a70aff09a80a5c32bbf`) completed successfully:
- HOVIYAT patch audit and fail-closed dispatch test passed;
- 356/356 declared Bridge method declarations passed the method-coverage test;
- Story RLS and Secret Chat validation contract tests passed;
- temporary device-auth probe succeeded and its test account was deleted;
- 13 Vitest files / 100 tests passed;
- TypeScript check passed;
- Vite production build passed in 21.25 seconds;
- 3,979 public assets (36,772,696 bytes) were restored;
- HOVIYAT dist identity/manifest/assets verification passed;
- real Chromium mobile-viewport startup and authenticated profile RPC smoke passed.
The Chromium boot timeline reached `ui-mounted` at 4,485 ms with no startup/bootstrap failure. GitHub Pages deploy was skipped for the isolated branch. Run details: https://github.com/Sadra915/Hoviyat/actions/runs/52973814048.

This confirms the CI path for the current web build, not complete manager feature parity, a physical Android run, an APK release or production deployment.

## Outstanding work

1. Upload the complete ZIP source tree and APK to the destination through a binary-capable Git transport or GitHub Release asset flow; do not mark this done until the remote tree/release confirms it.
2. Re-run the workflow after the legacy regression-source fix and address any further test failures.
3. Port the 687 unsupported manager-method pairs; classify each as implementable HOVIYAT feature, intentionally unavailable Telegram-only capability or unsupported legacy UI.
4. Complete semantic review of the 273 explicitly routed pairs and test real UI calls against Supabase.
5. Prioritize messages, Stories, stickers/animated emoji, wallet/economy, profile/user search and group/channel admin operations.
6. Audit SECURITY DEFINER grants and auth checks, RLS no-policy tables, Edge Function authorization, Storage access, Realtime publication permissions and rate limits.
7. Reconcile local migrations against live migration history; never replay the local directory blindly on production.
8. Complete web two-account tests, Android packaging/signing, and physical-device regression tests.
9. Keep private credentials and cryptographic keys outside Git and client bundles.

## Release status

Not production-ready. No successful end-to-end build, production deployment, release APK rebuild, complete manager parity or physical Android test has been established by this audit.
