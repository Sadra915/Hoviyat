# HOVIYAT — Next

پروژهٔ مستقل هویت بر پایهٔ رابط Web K، آداپترهای هویت و بک‌اند Supabase موجود.

> وضعیت فعلی: **مرحلهٔ Bootstrap و انتقال منابع**. این ریپو تازه ساخته شده و هنوز انتشار عملیاتی یا پورت کامل همهٔ قراردادهای Manager در آن تأیید نشده است.

## اصول معماری

```text
HOVIYAT UI (Web K source)
        │
        ▼
HOVIYAT Manager Bridge / Adapters
        │
        ▼
HOVIYAT domain services
        │
        ▼
Existing Supabase project
Auth · PostgreSQL · RLS · RPC · Realtime · Storage · Edge Functions
```

- Supabase پروژهٔ موجود مرجع داده و مجوزهاست؛ این انتقال، دیتابیس Production را reset یا migrate نمی‌کند.
- رابط باید تمام درخواست‌های Telegram/MTProto را قبل از فعال‌شدن مسیر کاربر هویت جایگزین کند.
- فقط متدی «پورت‌شده» شمرده می‌شود که call-site واقعی، ورودی/خروجی، خطا، update ordering و تست آن به Backend هویت متصل باشد.
- Runtime اختیاری باید fail-soft باشد؛ اما عملیات حساس نباید با پاسخ جعلی یا موفقیت ساختگی پوشانده شوند.
- کلید Service Role، VAPID private key، TURN secret، webhook secret و هر credential سمت‌سرور فقط در Supabase Secrets می‌ماند.

## منابع بازیابی‌شده

| منبع | واقعیت تأییدشده |
|---|---|
| ZIP مرجع 2026-12-25 | 11,263 فایل؛ 169,316,382 بایتِ استخراج‌شده؛ CRC سالم |
| APK Preview | 6,009 فایل؛ حدود 60.9 MB؛ فقط Visual Preview |
| APK Source Maps | 672 map؛ هر 672 دارای `sourcesContent`؛ حدود 4,187 منبع ثبت‌شده |
| Web K | upstream commit `9d427e76a688569596e495ab43873bf05513c45e` |
| HOVIYAT قدیمی | ریپوی قبلی به‌صورت منبع مرجع جداگانه نگهداری می‌شود |

APK داخل `assets/public/BUILD_INFO.txt` تصریح می‌کند که Backend به Supabase متصل نیست. بنابراین APK منبع معتبر برای منابع UI، خروجی bundle و source map است، نه منبع Auth یا دیتابیس.

## وضعیت واقعی Supabase موجود

پروژهٔ متصل `ejftgzrrjttntbsapjgz` در زمان ممیزی `ACTIVE_HEALTHY` بود. ممیزی فقط‌خواندنی تعدادهای زیر را ثبت کرد:

- 108 جدول عمومی؛ 108/108 دارای RLS
- 155 policy
- 255 function عمومی؛ 236 مورد با SECURITY DEFINER
- 96 trigger
- 25 جدول Realtime
- 9 Storage bucket
- 10 Edge Function فعال
- 257 migration version ثبت‌شده در تاریخچهٔ Supabase

ریپوی قبلی 169 فایل migration دارد. این دو فهرست هنوز به‌طور کامل با تاریخچهٔ 257 نسخه تطبیق داده نشده‌اند. تا تکمیل reconciliation، **ساخت دیتابیس تازه از روی migrationهای محلی مجاز/تضمین‌شده نیست**.

## برند و مجوز

تمام برندینگ قابل‌مشاهدهٔ محصول باید HOVIYAT باشد: عنوان، لوگو، favicon، metadata، نام برنامه و اعلان‌ها. با این حال مجوز GPL-3.0-only، copyright notices و attribution لازم برای کد upstream حذف نمی‌شوند. شناسه‌ها و اصطلاحات پروتکل نیز تا زمانی که قرارداد فنی هستند نباید با replace کورکورانه تغییر کنند.

## پیشرفت پورت

- سرویس‌ها و قابلیت‌های Supabase موجود، یک مرحله‌اند.
- پورت Managerهای UI مرحله‌ای جداست.
- معیار پایهٔ قبلی: 58 manager object و 973 قرارداد distinct در UI.
- در نسخهٔ handoff مورخ 25 دسامبر، اتصال آن قراردادها 0/973 گزارش شده بود.
- مقدار جدید فقط بعد از اجرای audit روی همین ریپو و عبور تست‌ها اعلام می‌شود؛ تعداد فایل‌ها یا متدهای allowlist به‌تنهایی معیار تکمیل نیست.

## ادامهٔ کار

1. بازیابی و pin کردن منابع Web K و HOVIYAT.
2. انتقال adapter، patch، test و migrationهای موجود.
3. انتقال source فعلی Edge Functions و ثبت migration gap.
4. ساخت audit واحد برای تمام manager call-siteها.
5. پورت مرحله‌ای Auth/Identity، users/peers، dialogs/messages، media، groups/channels، settings، stories/reactions، economy و سپس advanced surfaces.
6. CI برای syntax، unit tests، TypeScript، production build، browser interactions و Supabase permission probes.

هیچ تغییری روی Production Supabase یا ریپوی قبلی در مرحلهٔ bootstrap انجام نمی‌شود.
