// Two-step verification for administrators. Supabase issues a session at aal1
// after the password and only reaches aal2 after the authenticator code, so the
// claim in the token is the proof: no extra lookup, no trust in the client.
export const ADMIN_ROLES = new Set(["system_admin", "department_head", "schedule_coordinator", "department_officer"]);

export function aalOf(token: string): string {
  try {
    const payload = token.split(".")[1] ?? "";
    const json = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof json?.aal === "string" ? json.aal : "aal1";
  } catch {
    return "aal1";
  }
}

// A privileged call from an administrator who has an authenticator enrolled must
// carry aal2. An administrator who has not enrolled yet is not blocked: that is
// what keeps the rollout from locking anyone out before they set the app up.
export function needsSecondStep(role: string, enrolled: boolean, token: string) {
  return ADMIN_ROLES.has(role) && enrolled && aalOf(token) !== "aal2";
}
