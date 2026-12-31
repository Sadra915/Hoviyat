import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

export default {
  async fetch(req: Request) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

    const body = await req.json().catch(() => null) as {
      username?: unknown; recoveryCode?: unknown; newPassword?: unknown; scope?: unknown;
    } | null;
    const username = typeof body?.username === "string" ? body.username.trim().toLowerCase().replace(/^@/, "") : "";
    const recoveryCode = typeof body?.recoveryCode === "string" ? body.recoveryCode.trim() : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
    const scope = body?.scope === "admin" ? "admin" : "user";

    if (!/^[a-z0-9_]{3,20}$/.test(username) || recoveryCode.length < 12 || newPassword.length < 8 || newPassword.length > 128) {
      return json({ error: "اطلاعات بازیابی نامعتبر است." }, 400);
    }

    const { data: uid, error: verifyError } = await admin.rpc("verify_recovery_key_for_username", {
      p_username: username, p_code: recoveryCode,
    });
    if (verifyError) {
      console.error("recovery verify", verifyError);
      return json({ error: verifyError.message.includes("بیش از حد") ? verifyError.message : "بازیابی فعلاً در دسترس نیست." }, 429);
    }
    if (!uid) return json({ error: "نام کاربری یا کد بازیابی صحیح نیست." }, 401);

    if (scope === "admin" && uid !== "88398939-05fe-4363-9298-26d9c03c096b") {
      return json({ error: "این حساب دسترسی ادمین ندارد." }, 403);
    }

    const { error: updateError } = await admin.auth.admin.updateUserById(uid, { password: newPassword });
    if (updateError) {
      console.error("recovery password update", updateError);
      return json({ error: "تغییر رمز عبور انجام نشد." }, 500);
    }

    await admin.from("security_settings").update({
      recovery_key_hash: null,
      app_lock_enabled: false,
      biometric_enabled: false,
      twofa_enabled: false,
      twofa_secret_enc: null,
      updated_at: new Date().toISOString(),
    }).eq("uid", uid);

    await admin.from("user_sessions").delete().eq("uid", uid);

    return json({ ok: true, message: "رمز عبور تغییر کرد. اکنون با رمز جدید وارد شوید." });
  },
};