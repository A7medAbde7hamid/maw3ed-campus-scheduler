import { callCampusApi } from "@/lib/campus-api";

export async function GET() { return callCampusApi("schedule-get"); }
export async function PUT(request: Request) { return callCampusApi("schedule-save", request); }
// The review pages send { action: "submit" | "approve" | "return" | "publish", sessionIds, note }.
// callCampusApi sets its own "action" (so a client can never pick the API action), so the step travels as "transition".
export async function PATCH(request: Request) {
  const input = await request.json().catch(() => ({}));
  const forward = new Request(request.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ transition: input.action, sessionIds: input.sessionIds, note: input.note }) });
  return callCampusApi("schedule-transition", forward);
}
