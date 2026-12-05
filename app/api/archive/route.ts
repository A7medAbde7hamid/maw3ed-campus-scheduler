import { callCampusApi, callCampusApiWith } from "@/lib/campus-api";

export async function GET() { return callCampusApi("archive-list"); }
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const action = body?.action === "restore" ? "archive-restore" : body?.action === "delete" ? "archive-delete" : "archive-create";
  return callCampusApiWith(action, body as Record<string, unknown>);
}
