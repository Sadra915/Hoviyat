# هویت | HOVIYAT

ریپوی مستقل کلاینت هویت. این پروژه از رابط Web K پین‌شده، Adapter Layer مختص هویت و سرویس‌های Supabase موجود استفاده می‌کند.

**وضعیت فعلی: انتقال منابع و Bootstrap معماری؛ هنوز انتشار عملیاتی یا پورت همهٔ متدها تأیید نشده است.**

## معماری

```text
Web Client UI
    │
    ▼
HOVIYAT Manager Bridge
    │
    ▼
Domain Adapters
    │
    ▼
Supabase Auth · PostgreSQL · RLS · RPC · Realtime · Storage · Edge Functions
```

- منبع رابط اصلی در زیرماژول `upstream/telegram-web-k` به Commit ثابت `9d427e76a688569596e495ab43873bf05513c45e` پین شده است.
- کد قبلی هویت در زیرماژول `reference/hoviyat-previous` محفوظ مانده و در مسیر اجرای اصلی قرار ندارد.
- ۵۶ فایل Adapter/Manager و تست از شاخهٔ بازیابی قبلی وارد `telegram-webk/adapter/` شده‌اند.
- اسکریپت‌های Patch، ممیزی Manager، تست Chromium و Workflowهای Build منتقل شده‌اند.
- ۱۶۹ فایل Migration موجود در ریپوی قبلی و سورس هر ۱۰ Edge Function فعال Supabase به این ریپو وارد شده‌اند.

## منابع بازیابی‌شده

| منبع | مشخصات |
|---|---|
| ZIP مرجع | 69,698,694 bytes؛ 11,263 فایل؛ CRC سالم |
| حجم استخراج ZIP | 169,316,382 bytes |
| APK Preview | 60,915,332 bytes؛ 6,009 فایل |
| منبع Web UI | Web K روی Commit پین‌شده |
| APK Source Maps | 672 map با `sourcesContent`؛ منبع کمکی برای تحلیل |
| آیکون هویت | بازیابی از آرشیو قدیمی `archive/legacy-root-pwa/assets/icons/` |

APK در فایل `assets/public/BUILD_INFO.txt` خودش را Preview بصری معرفی می‌کند و اتصال Backend هویت در آن فعال نیست؛ بنابراین منبع بازیابی UI/باندل است، نه مرجع احراز هویت یا منطق دیتابیس.

## وضعیت Supabase موجود

پروژهٔ متصل `ejftgzrrjttntbsapjgz` در زمان ممیزی Read-only دارای وضعیت `ACTIVE_HEALTHY` بود:

- 108 جدول عمومی؛ 108/108 دارای RLS
- 155 policy
- 255 function عمومی؛ 236 مورد با SECURITY DEFINER
- 84 non-internal trigger (69 in the public schema)
- 25 جدول Realtime
- 9 Storage bucket
- 10 Edge Function فعال
- 257 migration version ثبت‌شده در تاریخچهٔ Supabase

هیچ Secret سمت‌سرور، Service Role key یا Private Key در Git قرار داده نشده است. کد Edge Functionها فقط از `Deno.env` مقدار می‌خواند.

## وضعیت پورت Managerها

- تعداد baseline در ممیزی قبلی: 58 Manager object و 973 قرارداد/جفت متد متمایز در UI.
- گزارش ZIP در 25 دسامبر، اتصال UI به آداپتر را 0/973 اعلام کرده بود.
- نسخهٔ بازیابی بعدی دارای 56 فایل آداپتر/تست است؛ این عدد تعداد فایل‌هاست، نه تعداد متدهای کامل پورت‌شده.
- عدد جدید پورت فقط پس از اجرای `scripts/audit-hoviyat-manager-surface.mjs` روی سورس پین‌شده و بررسی call-siteها گزارش می‌شود.
- متدهای Telegram/MTProto که Backend هویت معادل ندارد نباید با پاسخ جعلی یا allowlist صوری «کامل» اعلام شوند.

## انتشار

Workflow ساخت و تست موجود است. انتشار Pages با متغیر Repository Variable به نام `HOVIYAT_PUBLISH_ENABLED=true` کنترل می‌شود و تا زمانی که این مقدار فعال نشده، خروجی فقط Build/Artifact و تست خواهد بود.

برای تغییر ظاهر/عملکرد، ابتدا سورس پین‌شده دریافت، Adapterها اعمال، Audit اجرا و بعد Unit Tests، TypeScript، Vite و Chromium اجرا می‌شوند.

## مجوز و انتساب

کد رابط upstream تحت مجوز GPL-3.0-only ارائه شده است. فایل مجوز و انتساب upstream حفظ می‌شوند. برند محصول و آیکون‌های قابل‌مشاهدهٔ برنامه باید هویت باشند؛ شناسه‌ها و اصطلاحات فنی در سورس/تاریخچهٔ مجوز به‌صورت کورکورانه تغییر داده نمی‌شوند. جزئیات در `docs/BRANDING_AND_LICENSE.md`.

## مستندات

- [تطبیق تاریخچهٔ Migrationها](docs/SUPABASE_MIGRATION_RECONCILIATION.md)
- [برندینگ و مجوز](docs/BRANDING_AND_LICENSE.md)
- [مدل امنیت و نگهداری Secrets](docs/SECURITY_AND_SECRETS.md)
- [وضعیت انتقال و پورت](docs/PORT_STATUS.md)
