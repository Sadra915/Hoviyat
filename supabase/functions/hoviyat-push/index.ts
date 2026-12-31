import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-hoviyat-push-token",
  "Content-Type": "application/json",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function categoryFor(type: string): string {
  if (["new_message", "group_message"].includes(type)) return "messages";
  if (type === "story_like") return "reactions";
  if (["story_reply", "story_view"].includes(type)) return "stories";
  if ([
    "admin_stars_grant", "admin_premium_grant", "admin_premium_revoke",
    "gift_received", "admin_gift_grant", "paid_post_sale",
    "paid_post_deactivated", "paid_post_refund", "boost_activated"
  ].includes(type)) return "economy";
  return "security";
}

function quietHoursActive(prefs: any, now = new Date()): boolean {
  if (prefs?.quiet_hours_enabled !== true) return false;
  const toMinutes = (raw: string | null, fallback: string) => {
    const parts = String(raw || fallback).slice(0, 5).split(":").map(Number);
    if (!Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) return 0;
    return parts[0] * 60 + parts[1];
  };
  const timeZone = typeof prefs?.timezone === "string" && prefs.timezone
    ? prefs.timezone
    : "UTC";
  let current = now.getUTCHours() * 60 + now.getUTCMinutes();
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(now);
    const hour = Number(parts.find(p => p.type === "hour")?.value || "0");
    const minute = Number(parts.find(p => p.type === "minute")?.value || "0");
    current = hour * 60 + minute;
  } catch {
    // Invalid/missing timezone falls back to UTC rather than dropping notifications.
  }
  const start = toMinutes(prefs?.quiet_hours_start, "22:00");
  const end = toMinutes(prefs?.quiet_hours_end, "08:00");
  if (start === end) return false;
  return start < end
    ? current >= start && current < end
    : current >= start || current < end;
}

function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    return host === "fcm.googleapis.com"
      || host.endsWith(".push.services.mozilla.com")
      || host === "push.services.mozilla.com"
      || host.endsWith(".notify.windows.com")
      || host === "web.push.apple.com";
  } catch {
    return false;
  }
}

function notificationText(notification: any): { title: string; body: string } {
  const metadata = notification.metadata || {};
  switch (notification.type) {
    case "new_message":
      return { title: "پیام جدید در هویت", body: "یک پیام جدید دریافت کردی." };
    case "group_message":
      return { title: "پیام جدید در گروه", body: `در گروه «${metadata.group_name || "هویت"}» پیام جدید داری.` };
    case "story_like":
      return { title: "واکنش جدید", body: "یکی از کاربران استوری تو را پسندید." };
    case "story_reply":
      return { title: "پاسخ به استوری", body: metadata.preview || "به استوری تو پاسخ داده شد." };
    case "story_view":
      return { title: "بازدید استوری", body: "استوری تو دیده شد." };
    case "admin_stars_grant":
      return { title: "استارز هدیه هویت", body: `${Number(metadata.amount || 0).toLocaleString("fa-IR")} استارز به حسابت اضافه شد.` };
    case "admin_premium_grant":
      return { title: "پرمیوم هویت فعال شد", body: `اشتراک تو برای ${Number(metadata.days || 0).toLocaleString("fa-IR")} روز فعال شد.` };
    case "admin_premium_revoke":
      return { title: "وضعیت پرمیوم هویت", body: "اشتراک پرمیوم حساب تو تغییر کرد." };
    case "gift_received":
    case "admin_gift_grant":
      return { title: "هدیهٔ جدید هویت", body: `${metadata.emoji || "🎁"} ${metadata.title || "یک هدیه جدید"}` };
    case "paid_post_sale":
      return { title: "فروش محتوای ویژه", body: `${Number(metadata.creator_share || 0).toLocaleString("fa-IR")} استارز سهم تو ثبت شد.` };
    case "paid_post_deactivated":
      return { title: "مدیریت محتوای هویت", body: "یکی از محتواهای ویژهٔ تو غیرفعال شد." };
    case "paid_post_refund":
      return { title: "بازپرداخت استارز هویت", body: `${Number(metadata.refund_stars || 0).toLocaleString("fa-IR")} استارز به حسابت بازگردانده شد.` };
    case "boost_activated":
      return { title: "ارتقای هویت فعال شد", body: `ارتقای ${metadata.plan || "گروه یا کانال"} با موفقیت فعال شد.` };
    default:
      return { title: "اعلان هویت", body: String(metadata.text || "یک اعلان جدید داری.") };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "PUSH_SERVICE_CONFIGURATION_MISSING" }, 503);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "INVALID_JSON" }, 400); }
  const notificationId = String(body?.notification_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(notificationId)) return json({ error: "INVALID_NOTIFICATION_ID" }, 400);

  const { data: config, error: configError } = await admin.rpc("hoviyat_get_push_server_config");
  if (configError || !config?.webhookToken || !config?.vapidPublicKey || !config?.vapidPrivateKey) {
    console.error("HOVIYAT push config unavailable", configError?.message || "");
    return json({ error: "PUSH_SERVER_CONFIGURATION_MISSING" }, 503);
  }

  const suppliedToken = req.headers.get("x-hoviyat-push-token") || "";
  if (!constantTimeEqual(suppliedToken, String(config.webhookToken))) {
    return json({ error: "UNAUTHORIZED" }, 401);
  }

  const { data: notification, error: notificationError } = await admin
    .from("notifications")
    .select("id,user_id,type,target_id,metadata,created_at")
    .eq("id", notificationId)
    .maybeSingle();
  if (notificationError) return json({ error: "NOTIFICATION_LOOKUP_FAILED" }, 500);
  if (!notification) return json({ skipped: "NOTIFICATION_NOT_FOUND" }, 404);

  const { data: prefs } = await admin
    .from("hoviyat_app_preferences")
    .select("notifications_enabled,notification_preferences,quiet_hours_enabled,quiet_hours_start,quiet_hours_end,timezone")
    .eq("uid", notification.user_id)
    .maybeSingle();

  if (prefs?.notifications_enabled === false) return json({ sent: 0, skipped: "USER_DISABLED_NOTIFICATIONS" });
  const category = categoryFor(notification.type);
  if (prefs?.notification_preferences?.[category] === false) return json({ sent: 0, skipped: "CATEGORY_DISABLED" });
  if (quietHoursActive(prefs)) return json({ sent: 0, skipped: "QUIET_HOURS" });

  const { data: subscriptions, error: subError } = await admin
    .from("hoviyat_push_subscriptions")
    .select("id,endpoint,p256dh,auth_key,expiration_time")
    .eq("user_id", notification.user_id);
  if (subError) return json({ error: "SUBSCRIPTION_LOOKUP_FAILED" }, 500);
  if (!subscriptions?.length) return json({ sent: 0, skipped: "NO_PUSH_SUBSCRIPTIONS" });

  try {
    webpush.setVapidDetails(
      String(config.vapidSubject || "mailto:security@hoviyat.app"),
      String(config.vapidPublicKey),
      String(config.vapidPrivateKey)
    );
  } catch (error) {
    console.error("Invalid HOVIYAT VAPID configuration", error);
    return json({ error: "INVALID_VAPID_CONFIGURATION" }, 500);
  }

  const message = notificationText(notification);
  const payload = JSON.stringify({
    title: message.title,
    body: message.body,
    icon: "/assets/icons/icon-192.png",
    badge: "/assets/icons/favicon-64.png",
    tag: `hoviyat-${notification.id}`,
    data: {
      url: "/index.html?open=notifications",
      notificationId: notification.id,
      type: notification.type,
      targetId: notification.target_id
    }
  });

  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];
  for (const subscription of subscriptions) {
    try {
      if (!isAllowedPushEndpoint(String(subscription.endpoint || ""))) {
        console.warn("Skipping untrusted HOVIYAT push endpoint host");
        failed++;
        expiredIds.push(subscription.id);
        continue;
      }
      if (subscription.expiration_time && Number(subscription.expiration_time) <= Date.now()) {
        expiredIds.push(subscription.id);
        continue;
      }
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        expirationTime: subscription.expiration_time,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth_key }
      }, payload, { TTL: 3600, urgency: "normal" });
      sent++;
    } catch (error: any) {
      failed++;
      if (error?.statusCode === 404 || error?.statusCode === 410) {
        expiredIds.push(subscription.id);
      } else {
        console.warn("HOVIYAT push delivery failed", error?.statusCode || "", error?.message || "");
      }
    }
  }
  if (expiredIds.length) {
    await admin.from("hoviyat_push_subscriptions").delete().in("id", expiredIds);
  }
  return json({ sent, failed, removed_expired: expiredIds.length });
});