import { callCampusApi, callCampusApiWith } from "@/lib/campus-api";

// Approval delegation: the body says which action, the edge function validates,
// writes and audits it.
export async function GET() { return callCampusApi("delegation-list"); }
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  return callCampusApiWith(body?.action === "cancel" ? "delegation-cancel" : "delegation-save", body as Record<string, unknown>);
}
