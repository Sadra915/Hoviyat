# HOVIYAT Port Status

## Imported into the new repository

- 56 adapter/manager and adapter-test files from the previous recovery branch.
- Web K patch, source-fetch, asset-restore, manager-audit, dist-verification and Chromium smoke-test scripts.
- Adapter coverage audit and security/Story/Android regression tests.
- 169 locally available Supabase SQL migrations from the previous recovery snapshot.
- Source code for all 10 Edge Functions reported active by the connected Supabase project.
- Pinned source and previous-repository reference submodules.
- HOVIYAT logo/icon files required by the current build patch.

## Not equivalent to completed porting

A file copy is not a proof that a UI feature is connected. Each Manager contract must be checked for:
- actual upstream UI call-sites;
- dispatch/bridge registration;
- concrete implementation (not only an allowlist string);
- Supabase/RPC/Storage/Realtime mapping;
- auth context, user ownership and RLS;
- data shape, ordering and side effects;
- loading/error/retry behavior;
- tests of success, failure and unauthorized access;
- browser interaction test for the UI action.

## Baseline

The 2025-12-25 handoff report described 973 distinct Manager contract pairs and 0 connected to the primary UI in that handoff. A later recovery branch added 56 source/test files. This is not a current completion count. The current audit must run against the pinned source after build setup succeeds.

## Remaining high-risk surfaces

- complete message/reaction editing, forwarding and media lifecycle;
- group/channel permissions and administrative surfaces;
- Story creation, visibility, archive and media;
- custom emoji/sticker catalogue and animated media retrieval;
- Gifts, Stars, Premium and Boost ledgers, idempotency and refunds;
- Calls / TURN credentials / media negotiation;
- Secret Chat key protocol and device identity;
- settings and notification preference coverage;
- Mini App compatibility and capability scope;
- remaining Manager methods that are valid for HOVIYAT versus Telegram-only.
