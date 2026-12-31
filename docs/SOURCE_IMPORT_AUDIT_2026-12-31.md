# Source import audit — 2026-12-31

## Input artifacts verified

The user-provided files were read from the active upload mount and validated.

| Artifact | Size | Integrity / inventory |
|---|---:|---|
| `HOVIYAT_TELEGRAM_WEBK_ADAPTER_PROGRESS_2026-12-25.zip` | 69,698,694 bytes | ZIP CRC test passed; 11,263 files; 169,316,382 uncompressed bytes |
| `HOVIYAT_Telegram_WebK_Preview.apk` | 60,915,332 bytes | ZIP container readable; 6,009 entries; AndroidManifest.xml present; 672 source-map files |

SHA-256:
- ZIP: `44fdbfba2bad7c6a74eb401066e8394472f73dd96c0ce20c7413b3d60188a26b`
- APK: `07e10608902975cc0133177a5eecdeb309f973ef571077ad29bf9a54df7adb31`

## ZIP layout

The archive root is `HOVIYAT_TELEGRAM_WEBK_GITHUB_HANDOFF/`. It contains:
- `telegram-web-k/`: 11,150 files — full Web K source tree and project assets.
- `hoviyat-original/`: 82 files — previous HOVIYAT app source, docs and icon/style assets.
- `docs/`: 25 files — engineering, port and security documentation.
- `scripts/`: 1 file.
- Root handoff files: README, change log, source checksums, environment example and workflow.

The archive's CRC check passed. The source must retain upstream license and copyright notices. Product-facing branding can be HOVIYAT; upstream protocol symbols, attribution and license notices must not be blindly renamed.

## APK inventory

The APK is a readable ZIP-based Android package with 6,009 entries, including 5,527 files under `assets/` and 672 `.map` files. It is a useful secondary source for UI bundle and asset recovery. It is not treated as an authoritative source for backend behavior, credentials, or cryptographic protocol correctness.

## Destination repository snapshot

Destination: `Sadra915/Hoviyat`

At the time of this audit, the repository had 284 tracked blob entries on `main`. Its existing tree includes:
- 57 files under `telegram-webk/`;
- 194 files under `supabase/`;
- 11 test files;
- 16 archived legacy-root files;
- pinned-source and previous-repository submodule declarations.

The ZIP's 11,150-file Web K tree is substantially larger than the current tracked `telegram-webk/` adapter directory. The pinned upstream source is fetched by the build workflow; it is not equivalent to having the full source committed as ordinary files. The archive has been verified, but the complete binary ZIP and APK have **not** been uploaded as Git blobs in this commit.

## Current blockers / next actions

1. Import the ZIP's full source tree into the destination repository using a binary-capable Git transport or Git LFS where appropriate; do not claim the source import is complete until the remote tree confirms it.
2. Keep the APK as a reference artifact or release asset, not as executable source.
3. Reconcile all ZIP migrations with the existing Supabase migration history before applying anything. Do not replay old migrations blindly against production.
4. Re-run the pinned-source manager inventory and map every UI method to a concrete HOVIYAT adapter, Supabase RPC/table/storage/realtime operation, or an explicitly unsupported Telegram-only feature.
5. Run unit tests, TypeScript, production build and Android-sized browser smoke tests before publishing.
6. Keep all service-role keys, signing keys, VAPID private keys and device secrets outside Git.

## Honest completion status

This commit records artifact validation and repository comparison only. It does not claim that all 973 UI manager contracts are ported, that the APK was rebuilt, or that the app is production-ready.
