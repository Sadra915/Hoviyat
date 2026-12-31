# HOVIYAT APK Preview Recovery

This directory records the recovery of the user-supplied `HOVIYAT_Telegram_WebK_Preview.apk`.

## Critical classification

The APK's own `assets/public/BUILD_INFO.txt` explicitly says:

- Build type: visual preview only.
- Backend: not connected to HOVIYAT Supabase.
- Accounts/messages: upstream Telegram Web K flow, not HOVIYAT identity.

Therefore this package is **recovery/reference material only**. Do not place its bundled web client directly into the production HOVIYAT runtime or claim its buttons are backed by the HOVIYAT services.

## Extraction breakdown

| Package | Contents | Files |
|---|---|---:|
| `01_WEB_RUNTIME.zip` | HTML, JS chunks, CSS, fonts, images, workers, WASM, audio and other public assets | 4,852 |
| `02_SOURCE_MAPS.zip` | Original source maps, preserved unchanged | 672 maps + index |
| `03_RECOVERED_SOURCE.zip` | Source text restored from `sourcesContent`; conflicts preserved separately | 3,300 unique source paths |
| `04_CAPACITOR_BRIDGE.zip` | Native bridge and Capacitor configuration | 3 |
| `05_ANDROID_PACKAGE.zip` | Android manifest, DEX bytecode, resources, Kotlin metadata and signing metadata | 482 |

The five ZIP files were generated as separately downloadable extraction packages. Their exact byte sizes and SHA-256 checksums are recorded in `ARCHIVE_PARTS.json`. The original APK SHA-256 and package metadata are in `APK_RECOVERY_MANIFEST.json`.

**Git transfer status:** the recovery README, manifest, part checksums and extraction script are committed to this repository. The five bulky binary ZIP packages are not included in Git history in this commit; they are separate companion downloads and still need to be uploaded to a GitHub Release or other binary-artifact store. This directory does not claim that those binary ZIPs have already been pushed to GitHub.

## Source provenance

The build declares upstream Telegram Web K commit:

`9d427e76a688569596e495ab43873bf05513c45e`

That exact commit is already pinned as the `upstream/telegram-web-k` submodule in this repository. The extracted source maps provide a second recovery copy of source text and provenance; they are not a substitute for reviewing the pinned upstream source.

## Recovery counts

- APK ZIP integrity: PASS.
- Original archive: 60,915,332 bytes.
- Source-map files: 672.
- Source entries: 4,187.
- Source entries containing text: 4,101.
- Reconstructed unique paths: 3,300.
- Paths with conflicting source versions: 2 (variants retained).
- Source entries without embedded content: 86.

## Native-code limitation

The four DEX files are preserved in the Android package bundle. They are compiled bytecode, not Java/Kotlin source. JADX/apktool were not available in the extraction environment, so no decompilation is claimed.

## Safe reuse rules

1. Treat the preview as an upstream UI/runtime reference.
2. Rebuild HOVIYAT's authentication, messaging and every manager operation against the existing HOVIYAT adapters and Supabase contracts.
3. Keep the bundled upstream license and notices when reusing or redistributing code.
4. Do not import binaries or scripts into the production path without inspection and tests.

## Re-run extraction

Use the helper script in `scripts/recover-hoviyat-preview-apk.py`:

```bash
python scripts/recover-hoviyat-preview-apk.py HOVIYAT_Telegram_WebK_Preview.apk --out HOVIYAT_APK_RECOVERY
```
