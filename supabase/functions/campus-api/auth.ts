// Who is calling: the caller's profile, their role, and the CORS-safe view of
// them the rest of the function works with.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import type { User } from "npm:@supabase/supabase-js@2.118.0";
import { admin, supabaseUrl, publishableKey } from "./config.ts";

export type Role = "system_admin" | "department_head" | "schedule_coordinator" | "department_officer" | "schedule_creator" | "student";
export type Profile = { id: string; email: string; display_name: string; campus_role: Role; department_id: string | null; group_id: string | null; active: boolean; schedule_years?: number[] | null; mfa_enrolled?: boolean };

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data } = await admin.from("campus_profiles").select("id,email,display_name,campus_role,department_id,group_id,active,schedule_years,mfa_enrolled").eq("id", userId).maybeSingle();
  return data as Profile | null;
}

export async function authenticatedUser(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return { error: "سجّل الدخول أولًا.", status: 401 as const };
  const identity = createClient(supabaseUrl, publishableKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await identity.auth.getUser(token);
  if (error || !data.user) return { error: "الجلسة غير صالحة. سجّل الدخول مرة أخرى.", status: 401 as const };
  return { authUser: data.user, profile: await getProfile(data.user.id), token, status: 200 as const };
}

export function asCampusUser(authUser: User, profile: Profile) {
  return { id: authUser.id, name: profile.display_name, email: profile.email, campusRole: profile.campus_role, departmentId: profile.department_id ?? undefined, groupId: profile.group_id ?? undefined, scheduleYears: profile.schedule_years ?? undefined, active: profile.active };
}

export function hasRole(profile: Profile | null, ...roles: Role[]) {
  return !!profile?.active && roles.includes(profile.campus_role);
}

// Registry rows carry the official name from the college roster; 'طالب' is the placeholder
// left on rows imported without a name, so those fall back to what the student typed.
