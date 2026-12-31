# Branding and License

## Product brand

The product name, visible application title, login/recovery copy, installed-app manifest, visible logo, favicon, icon family, splash/preview branding and user-facing notifications must identify the product as **هویت / HOVIYAT**.

The current build patch:
- rewrites active English UI labels and sign-in/recovery labels at the display layer;
- replaces the upstream inline logo and favicon/manifest surfaces with HOVIYAT artwork;
- sources the raster HOVIYAT icons from the preserved legacy archive at `archive/legacy-root-pwa/assets/icons/`;
- removes upstream sponsored-ad UI and Telegram destinations from the HOVIYAT product surface;
- keeps bundled animation, Lottie, emoji and sticker assets from the pinned upstream source.

## What must not be deleted

The source project is licensed under GPL-3.0-only. Preserve:
- the complete upstream `LICENSE` file;
- required copyright and attribution notices;
- notices in source files where the license requires them;
- a record of the pinned source repository and commit.

Removing a trademark/logo from the product UI is not permission to remove upstream copyright or licensing notices.

## Technical identifiers

Do not perform a blind global string replacement over protocol identifiers, database schemas or historical source:
- package/import/module names that are required for source integrity;
- MTProto, TL schema and Telegram API method names still referenced by upstream source;
- migration history and old archive files;
- upstream source provenance and attribution.

Those technical identifiers are not product branding. HOVIYAT runtime adapters must ensure the UI does not route user actions to the Telegram network or MTProto backend.

## Branding verification

The existing distribution verifier checks the emitted HOVIYAT logo and favicon. Add a separate source/UI text scan before declaring the rebrand complete. The scan must distinguish:
1. visible UI copy / product metadata (must be HOVIYAT),
2. upstream legal attributions (must remain),
3. protocol symbols or technical references (must be classified, not blindly renamed),
4. dead/archived code (must not be imported into runtime accidentally).
