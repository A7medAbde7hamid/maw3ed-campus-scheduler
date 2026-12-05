import { callCampusApi, callCampusApiWith } from "@/lib/campus-api";

// Buildings: the body says which action, the edge function validates and audits.
export async function GET() { return callCampusApi("building-list"); }
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  return callCampusApiWith(body?.action === "delete" ? "building-delete" : "building-save", body as Record<string, unknown>);
}
