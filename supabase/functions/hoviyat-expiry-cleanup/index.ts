import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const expectedSecret = Deno.env.get("HOVIYAT_EXPIRY_CLEANUP_TOKEN") ?? "";
const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type,x-hoviyat-cleanup-token",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Content-Type": "application/json",
};

function response(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response(405, { error: "METHOD_NOT_ALLOWED" });
  if (!supabaseUrl || !serviceRoleKey) {
    return response(503, { error: "CLEANUP_SERVICE_CONFIGURATION_MISSING" });
  }

  const supplied = req.headers.get("x-hoviyat-cleanup-token") ?? "";
  let token = expectedSecret;
  if (!token) {
    const { data, error } = await admin.rpc("get_hoviyat_expired_media_cleanup_config");
    if (error) return response(503, { error: "CLEANUP_SECRET_LOOKUP_FAILED" });
    token = Array.isArray(data) ? String(data[0]?.cleanup_token ?? "") : String(data?.cleanup_token ?? "");
  }
  if (!token || supplied.length !== token.length) {
    return response(401, { error: "UNAUTHORIZED" });
  }
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ supplied.charCodeAt(i);
  if (diff !== 0) return response(401, { error: "UNAUTHORIZED" });

  const { data: jobs, error: claimError } = await admin.rpc("claim_hoviyat_expired_media_cleanup", {
    p_limit: 100,
  });
  if (claimError) return response(500, { error: "CLEANUP_QUEUE_CLAIM_FAILED" });

  let succeeded = 0;
  let failed = 0;
  for (const job of (jobs ?? []) as Array<{ id: number; bucket_id: string; object_path: string }>) {
    try {
      if (!job.bucket_id || !job.object_path || job.object_path.startsWith("/") || job.object_path.includes("..")) {
        throw new Error("INVALID_STORAGE_OBJECT_PATH");
      }
      const { error: removeError } = await admin.storage.from(job.bucket_id).remove([job.object_path]);
      if (removeError) throw removeError;
      const { error: finishError } = await admin.rpc("finish_hoviyat_expired_media_cleanup", {
        p_id: job.id,
        p_success: true,
        p_error: null,
      });
      if (finishError) throw finishError;
      succeeded++;
    } catch (error) {
      const message = error instanceof Error ? error.message : "STORAGE_DELETE_FAILED";
      await admin.rpc("finish_hoviyat_expired_media_cleanup", {
        p_id: job.id,
        p_success: false,
        p_error: message,
      });
      failed++;
    }
  }

  return response(200, {
    claimed: (jobs ?? []).length,
    succeeded,
    failed,
    complete: (jobs ?? []).length === 0 || failed === 0,
  });
});
