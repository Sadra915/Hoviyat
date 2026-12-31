import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const ratePepper = Deno.env.get("HOVIYAT_AUTH_RATE_PEPPER") ?? serviceRoleKey;

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Content-Type": "application/json",
};

function response(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function normalizePhone(value: unknown): string | null {
  const digits: Record<string,string> = {
    "۰":"0","۱":"1","۲":"2","۳":"3","۴":"4","۵":"5","۶":"6","۷":"7","۸":"8","۹":"9",
    "٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9",
  };
  let phone = String(value ?? "").replace(/[۰-۹٠-٩]/g, (digit) => digits[digit] ?? digit)
    .trim().replace(/[\s().-]/g, "");
  if (phone.startsWith("00")) phone = "+" + phone.slice(2);
  return /^\+[1-9][0-9]{7,14}$/.test(phone) ? phone : null;
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response(405, { error: "METHOD_NOT_ALLOWED" });
  if (!supabaseUrl || !serviceRoleKey || !ratePepper) {
    return response(503, { error: "AUTH_SERVICE_CONFIGURATION_MISSING" });
  }
  if (req.headers.get("content-length") && Number(req.headers.get("content-length")) > 8192) {
    return response(413, { error: "REQUEST_TOO_LARGE" });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return response(400, { error: "INVALID_JSON" });
  }
  if (body.action !== "signup") return response(400, { error: "UNSUPPORTED_ACTION" });

  const phone = normalizePhone(body.phone);
  const password = String(body.password ?? "");
  const username = String(body.username ?? "").trim().toLowerCase();
  const displayName = String(body.display_name ?? "").trim();
  if (!phone) return response(400, { error: "INVALID_PHONE_FORMAT" });
  if (password.length < 8 || password.length > 128) return response(400, { error: "INVALID_PASSWORD_LENGTH" });
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return response(400, { error: "INVALID_USERNAME" });
  if (displayName.length > 48) return response(400, { error: "INVALID_DISPLAY_NAME" });

  const phoneHash = await sha256(phone);
  const forwardedIp = req.headers.get("cf-connecting-ip")
    ?? req.headers.get("x-real-ip")
    ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? "unknown";
  const ipHash = await sha256(ratePepper + ":" + forwardedIp);
  const { data: allowed, error: rateError } = await admin.rpc("hoviyat_phone_auth_rate_allow", {
    p_phone_hash: phoneHash,
    p_ip_hash: ipHash,
    p_action: "signup",
  });
  if (rateError) return response(503, { error: "RATE_LIMIT_SERVICE_UNAVAILABLE" });
  if (!allowed) return response(429, { error: "SIGNUP_RATE_LIMITED" });

  // This is a private Auth identifier only; it is not a reachable mailbox and does not verify phone ownership.
  const loginAlias = phoneHash + "@accounts.hoviyat.invalid";
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: loginAlias,
    password,
    email_confirm: true,
    user_metadata: {
      username,
      display_name: displayName || username,
    },
    app_metadata: {
      hoviyat_phone_login: true,
    },
  });

  if (createError || !created.user) {
    // Deliberately avoid account/phone enumeration.
    return response(409, { error: "ACCOUNT_UNAVAILABLE", message: "این شماره یا شناسه قبلاً استفاده شده یا ثبت‌نام در دسترس نیست." });
  }

  const { error: registerError } = await admin.rpc("register_hoviyat_password_phone_account", {
    p_user_id: created.user.id,
    p_phone_e164: phone,
    p_email_alias: loginAlias,
  });

  if (registerError) {
    await admin.auth.admin.deleteUser(created.user.id);
    // Duplicate phone mapping and Auth provisioning failures intentionally share the same response.
    return response(409, { error: "ACCOUNT_UNAVAILABLE", message: "این شماره یا شناسه قبلاً استفاده شده یا ثبت‌نام در دسترس نیست." });
  }

  return response(200, {
    ok: true,
    user_id: created.user.id,
    message: "حساب ساخته شد. شماره فقط شناسه ورود است و به‌عنوان شماره تأییدشده یا قابل جست‌وجو ثبت نشده است.",
  });
});
