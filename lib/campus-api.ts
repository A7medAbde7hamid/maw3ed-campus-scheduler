import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { CampusRole, CampusUser } from "@/lib/auth";

const apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export async function callCampusApi(action: string, request?: Request) {
  if (!apiUrl || !publishableKey) return NextResponse.json({ error: "اتصال قاعدة بيانات Supabase غير مكتمل." }, { status: 503 });
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "سجّل الدخول أولًا." }, { status: 401 });
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return NextResponse.json({ error: "انتهت الجلسة. سجّل الدخول مرة أخرى." }, { status: 401 });
  const input = request ? await request.json().catch(() => ({})) : {};
  return invoke("/functions/v1/campus-api", { ...input, action }, session.access_token);
}

// Same authenticated call as callCampusApi, for a caller that has already parsed
// the input instead of forwarding a Request.
export async function callCampusApiWith(action: string, input: Record<string, unknown>) {
  if (!apiUrl || !publishableKey) return NextResponse.json({ error: "اتصال قاعدة بيانات Supabase غير مكتمل." }, { status: 503 });
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "سجّل الدخول أولًا." }, { status: 401 });
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return NextResponse.json({ error: "انتهت الجلسة. سجّل الدخول مرة أخرى." }, { status: 401 });
  return invoke("/functions/v1/campus-api", { ...input, action }, session.access_token);
}

export async function callPublicCampusApiWith(action: string, input: Record<string, unknown>) {
  if (!apiUrl || !publishableKey) return NextResponse.json({ error: "اتصال قاعدة بيانات Supabase غير مكتمل." }, { status: 503 });
  return invoke("/functions/v1/campus-api", { ...input, action });
}

export async function callPublicCampusApi(action: string) {
  if (!apiUrl || !publishableKey) return NextResponse.json({ error: "اتصال قاعدة بيانات Supabase غير مكتمل." }, { status: 503 });
  return invoke("/functions/v1/campus-api", { action });
}

async function invoke(path: string, body: Record<string, unknown>, accessToken?: string) {
  const response = await fetch(`${apiUrl}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      apikey: publishableKey!,
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
  }).catch(() => null);
  if (!response) return NextResponse.json({ error: "تعذر الاتصال بخدمة قاعدة البيانات." }, { status: 503 });
  const payload = await response.json().catch(() => ({ error: "استجابة غير صالحة من خدمة قاعدة البيانات." }));
  return NextResponse.json(payload, { status: response.status });
}

export async function currentUser(): Promise<CampusUser | null> {
  const response = await callCampusApi("profile");
  if (!response.ok) return null;
  const result = await response.json();
  return result.user as CampusUser;
}

export async function requireRoles(...roles: CampusRole[]) {
  const user = await currentUser();
  if (!user) return { user: null, status: 401 as const };
  if (roles.length && !roles.includes(user.campusRole)) return { user: null, status: 403 as const };
  return { user, status: 200 as const };
}
