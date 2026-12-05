// Configuration, Supabase clients and HTTP plumbing for the campus API.
// Everything here reads the function's own environment; nothing here knows about
// a single feature, so every other module can import it without a cycle.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

export const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
export const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
const legacyServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const secretKeyMap = Deno.env.get("SUPABASE_SECRET_KEYS");
export const secretKey = (secretKeyMap ? JSON.parse(secretKeyMap).default : undefined) ?? legacyServiceKey;
if (!supabaseUrl || !publishableKey || !secretKey) throw new Error("Supabase function service configuration is missing.");
// The first administrator's address is configuration, never code: it lives in the
// function's secrets as INITIAL_ADMIN_EMAIL and is compared on the server only.
export const initialAdminEmail = (Deno.env.get("INITIAL_ADMIN_EMAIL") ?? "").trim().toLowerCase();

export const mailer = createClient(supabaseUrl, publishableKey, { auth: { autoRefreshToken: false, persistSession: false } });
export const portalOrigins = ["https://maw3ed-student-portal.vercel.app"];
export const admin = createClient(supabaseUrl, secretKey, { auth: { autoRefreshToken: false, persistSession: false } });
// Only the college's own applications may call this function from a browser.
// The allow-origin header is set per request in withCors(), so a page on any
// other site gets no header and the browser refuses to hand it the response.
export const officialOrigins = new Set([
  "https://maw3ed-campus-scheduler.vercel.app",
  "https://maw3ed-student-portal.vercel.app",
  ...(Deno.env.get("EXTRA_ALLOWED_ORIGINS") ?? "").split(",").map((value) => value.trim()).filter(Boolean),
]);
export const corsHeaders = {
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
};

export function reply(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

export function clientIp(request: Request) {
  const pick = (name: string) => {
    const v = request.headers.get(name)?.trim();
    return v && /^[0-9a-fA-F:.]{3,45}$/.test(v) ? v : null;
  };
  return pick("cf-connecting-ip") ?? pick("sb-forwarded-for") ?? "unknown";
}
// Bounded, predictable cleanup (brief PERF-03): the old version deleted at random
// with a 2% chance per request, so a quiet period could leave rows forever and a
// busy one could run the delete on every call. Now at most one cleanup every ten
// minutes, marked by a row of its own, and it never touches a fresh row.
