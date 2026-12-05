import { callCampusApi, callCampusApiWith } from "@/lib/campus-api";

// The academic calendar: the body says which action, the edge function validates
// and audits the write.
export async function GET() { return callCampusApi("calendar-list"); }
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  return callCampusApiWith(body?.action === "delete" ? "calendar-delete" : "calendar-save", body as Record<string, unknown>);
}
