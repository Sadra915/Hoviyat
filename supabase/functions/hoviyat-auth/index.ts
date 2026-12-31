import { createClient } from "npm:@supabase/supabase-js@2.121.0";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const authClient = createClient(supabaseUrl, publicKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers });
}

function normalizePhone(input: unknown): string {
  const map: Record<string, string> = {
    "۰":"0","۱":"1","۲":"2","۳":"3","۴":"4","۵":"5","۶":"6","۷":"7","۸":"8","۹":"9",
    "٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9",
  };
  let phone = String(input ?? "").replace(/[۰-۹٠-٩]/g, (digit) => map[digit] ?? digit)
    .trim().replace(/[\s().-]/g, "");
  if (phone.startsWith("00")) phone = "+" + phone.slice(2);
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error("شماره را با کد کشور وارد کن؛ مثال: +98912XXXXXXX");
  return phone;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function syntheticEmail(phone: string): Promise<string> {
  return "p" + await sha256("HOVIYAT_PHONE_LOGIN_V1:" + phone) + "@login.hoviyat.invalid";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply(405, { error: "METHOD_NOT_ALLOWED" });
  if (!supabaseUrl || !serviceRoleKey || !publicKey) {
    return reply(503, { error: "AUTH_SERVICE_CONFIGURATION_MISSING" });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "INVALID_JSON" });
  }

  if (body.action === "link_device") {
    try {
      const authorization = req.headers.get("authorization") || "";
      const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
      if (!accessToken) return reply(401, { error: "AUTH_REQUIRED" });

      const { data: authenticated, error: tokenError } = await authClient.auth.getUser(accessToken);
      const currentUser = authenticated?.user;
      if (tokenError || !currentUser) return reply(401, { error: "AUTH_SESSION_INVALID" });

      const currentEmail = String(currentUser.email || "").toLowerCase();
      const deviceEmail = /^device-[0-9a-f-]{36}@device\.hoviyat\.invalid$/i.test(currentEmail);
      if (currentUser.app_metadata?.hoviyat_identity_mode !== "device" || !deviceEmail) {
        return reply(403, { error: "DEVICE_ACCOUNT_LINK_NOT_ALLOWED" });
      }

      const phone = normalizePhone(body.phone);
      const password = String(body.password ?? "");
      const username = String(body.username ?? "").trim().toLowerCase();
      const displayName = String(body.displayName ?? "").trim();

      if (password.length < 10 || password.length > 128) {
        return reply(400, { error: "PASSWORD_LENGTH_INVALID", message: "رمز عبور باید حداقل ۱۰ و حداکثر ۱۲۸ نویسه باشد." });
      }
      if (!/^[a-z0-9_]{3,20}$/.test(username)) {
        return reply(400, { error: "USERNAME_INVALID", message: "شناسه باید ۳ تا ۲۰ نویسه و شامل حروف کوچک انگلیسی، عدد یا _ باشد." });
      }
      if (displayName.length > 48) return reply(400, { error: "DISPLAY_NAME_TOO_LONG" });

      const forwarded = req.headers.get("cf-connecting-ip")
        ?? req.headers.get("x-real-ip")
        ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
        ?? "unknown";
      const phoneHash = await sha256(phone);
      const ipHash = await sha256(forwarded.slice(0, 128));
      const { data: allowed, error: rateError } = await admin.rpc("hoviyat_check_auth_signup_rate", {
        p_phone_hash: phoneHash,
        p_ip_hash: ipHash,
      });
      if (rateError) return reply(503, { error: "SIGNUP_RATE_CHECK_UNAVAILABLE" });
      if (allowed !== true) return reply(429, { error: "SIGNUP_RATE_LIMITED", message: "تعداد تلاش‌ها زیاد است؛ کمی بعد دوباره امتحان کن." });

      const { data: usernameOwner, error: usernameError } = await admin.from("profiles")
        .select("id")
        .eq("username", username)
        .neq("id", currentUser.id)
        .maybeSingle();
      if (usernameError) return reply(503, { error: "PROFILE_USERNAME_CHECK_UNAVAILABLE" });
      if (usernameOwner) return reply(409, { error: "USERNAME_ALREADY_TAKEN", message: "این نام کاربری قبلاً انتخاب شده است." });

      // The current device identity stays the same UUID. Bind the phone to that
      // account before changing its Auth login alias; retries are idempotent.
      const { error: bindError } = await admin.rpc("service_bind_hoviyat_phone_login_identifier", {
        p_user_id: currentUser.id,
        p_phone_e164: phone,
      });
      if (bindError) {
        return reply(409, { error: "PHONE_IDENTIFIER_UNAVAILABLE", message: "این شماره برای حساب دیگری ثبت شده است." });
      }

      const email = await syntheticEmail(phone);
      const nextDisplayName = displayName || username;
      const nextMetadata = {
        ...(currentUser.user_metadata || {}),
        username,
        display_name: nextDisplayName,
        hoviyat_login_method: "phone_password",
        hoviyat_phone_is_verified: false,
      };
      const nextAppMetadata = {
        ...(currentUser.app_metadata || {}),
        hoviyat_identity_mode: "phone_password",
        hoviyat_phone_login: true,
      };
      const { error: updateError } = await admin.auth.admin.updateUserById(currentUser.id, {
        email,
        password,
        email_confirm: true,
        user_metadata: nextMetadata,
        app_metadata: nextAppMetadata,
      });
      if (updateError) {
        console.error("HOVIYAT_DEVICE_LINK_AUTH_UPDATE_FAILED", updateError.code || "unknown");
        return reply(409, { error: "PHONE_LOGIN_ALIAS_UNAVAILABLE", message: "اتصال ورود تلفنی کامل نشد. همان حساب قبلی حفظ شده؛ شماره یا رمز را بررسی کن و دوباره تلاش کن." });
      }

      const { error: profileError } = await admin.from("profiles")
        .update({ username, display_name: nextDisplayName })
        .eq("id", currentUser.id);
      if (profileError) {
        // Auth credentials have been upgraded; profile editing can repair this
        // non-auth field later without creating or replacing the account.
        console.error("HOVIYAT_DEVICE_LINK_PROFILE_UPDATE_FAILED", profileError.code || "unknown");
      }

      const { data: signedIn, error: signInError } = await authClient.auth.signInWithPassword({
        email,
        password,
      });
      if (signInError || !signedIn.session) {
        return reply(503, { error: "PHONE_LINK_SESSION_FAILED", message: "حساب قبلی به ورود تلفنی متصل شد؛ دوباره با همین شماره و رمز وارد شو." });
      }

      return reply(200, {
        ok: true,
        linked_existing_account: true,
        access_token: signedIn.session.access_token,
        refresh_token: signedIn.session.refresh_token,
        expires_at: signedIn.session.expires_at,
        user: {
          id: signedIn.user.id,
          username,
          display_name: nextDisplayName,
          phone_login: phone,
          phone_verified: false,
        },
      });
    } catch (error) {
      return reply(400, {
        error: "INVALID_PHONE_LINK_INPUT",
        message: error instanceof Error ? error.message : "اتصال شماره به حساب قبلی انجام نشد.",
      });
    }
  }

  if (body.action !== "signup") return reply(400, { error: "UNSUPPORTED_AUTH_ACTION" });

  try {
    const phone = normalizePhone(body.phone);
    const password = String(body.password ?? "");
    const username = String(body.username ?? "").trim().toLowerCase();
    const displayName = String(body.displayName ?? "").trim();

    if (password.length < 10 || password.length > 128) {
      return reply(400, { error: "PASSWORD_LENGTH_INVALID", message: "رمز عبور باید حداقل ۱۰ و حداکثر ۱۲۸ نویسه باشد." });
    }
    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      return reply(400, { error: "USERNAME_INVALID", message: "شناسه باید ۳ تا ۲۰ نویسه و شامل حروف کوچک انگلیسی، عدد یا _ باشد." });
    }
    if (displayName.length > 48) {
      return reply(400, { error: "DISPLAY_NAME_TOO_LONG" });
    }

    const forwarded = req.headers.get("cf-connecting-ip")
      ?? req.headers.get("x-real-ip")
      ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      ?? "unknown";
    const phoneHash = await sha256(phone);
    const ipHash = await sha256(forwarded.slice(0, 128));

    const { data: allowed, error: rateError } = await admin.rpc("hoviyat_check_auth_signup_rate", {
      p_phone_hash: phoneHash,
      p_ip_hash: ipHash,
    });
    if (rateError) return reply(503, { error: "SIGNUP_RATE_CHECK_UNAVAILABLE" });
    if (allowed !== true) return reply(429, { error: "SIGNUP_RATE_LIMITED", message: "تعداد تلاش‌ها زیاد است؛ کمی بعد دوباره امتحان کن." });

    const email = await syntheticEmail(phone);
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        username,
        display_name: displayName || username,
        hoviyat_login_method: "phone_password",
        hoviyat_phone_is_verified: false,
      },
    });

    if (createError || !created.user) {
      // A retry can reach this branch when an earlier signup already created the
      // deterministic phone alias. Never expose account existence; only grant a
      // session when the supplied password successfully authenticates that account.
      const duplicateAlias = createError?.code === "email_exists"
        || /already been registered|already exists/i.test(String(createError?.message || ""));
      if (duplicateAlias) {
        const { data: existingLogin, error: existingLoginError } = await authClient.auth.signInWithPassword({
          email,
          password,
        });
        if (!existingLoginError && existingLogin.session && existingLogin.user) {
          const metadata = existingLogin.user.user_metadata || {};
          return reply(200, {
            ok: true,
            existing_account: true,
            access_token: existingLogin.session.access_token,
            refresh_token: existingLogin.session.refresh_token,
            expires_at: existingLogin.session.expires_at,
            user: {
              id: existingLogin.user.id,
              username: String(metadata.username || username),
              display_name: String(metadata.display_name || displayName || username),
              phone_login: phone,
              phone_verified: false,
            },
          });
        }
        // Same generic response whether the identifier is unknown or the password
        // does not match. This avoids turning signup into a phone-enumeration API.
        return reply(200, {
          ok: false,
          error: "SIGNUP_OR_LOGIN_UNAVAILABLE",
          message: "ساخت حساب با این اطلاعات انجام نشد. اگر قبلاً حساب هویت ساخته‌ای، حالت «ورود» را انتخاب کن و رمز درست را وارد کن؛ در غیر این صورت اطلاعات را بررسی کن.",
        });
      }
      return reply(409, {
        error: "ACCOUNT_CREATE_FAILED",
        message: "ساخت حساب ممکن نشد. اطلاعات را بررسی کن یا کمی بعد دوباره تلاش کن.",
      });
    }

    const userId = created.user.id;
    const { error: bindError } = await admin.rpc("service_bind_hoviyat_phone_login_identifier", {
      p_user_id: userId,
      p_phone_e164: phone,
    });
    if (bindError) {
      await admin.auth.admin.deleteUser(userId);
      return reply(409, { error: "PHONE_IDENTIFIER_UNAVAILABLE", message: "این شماره برای حساب دیگری ثبت شده است." });
    }

    const { data: signedIn, error: signInError } = await authClient.auth.signInWithPassword({
      email,
      password,
    });
    if (signInError || !signedIn.session) {
      await admin.auth.admin.deleteUser(userId);
      return reply(503, { error: "SIGNUP_SESSION_FAILED" });
    }

    return reply(200, {
      access_token: signedIn.session.access_token,
      refresh_token: signedIn.session.refresh_token,
      expires_at: signedIn.session.expires_at,
      user: {
        id: signedIn.user.id,
        username,
        display_name: displayName || username,
        phone_login: phone,
        phone_verified: false,
      },
    });
  } catch (error) {
    return reply(400, {
      error: "INVALID_SIGNUP_INPUT",
      message: error instanceof Error ? error.message : "اطلاعات ثبت‌نام معتبر نیست.",
    });
  }
});
