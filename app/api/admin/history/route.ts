import { NextResponse } from "next/server";
import { callCampusApi } from "@/lib/campus-api";

export async function GET() { return callCampusApi("history-list"); }

// The client picks between restore and export; the API action itself is chosen
// here, so a caller can never reach another privileged action through this route.
export async function POST(request: Request) {
  const input = await request.json().catch(() => ({}));
  const action = input.op === "restore" ? "history-restore" : input.op === "export" ? "history-export" : null;
  if (!action) return NextResponse.json({ error: "إجراء غير معروف." }, { status: 400 });
  const forward = new Request(request.url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ historyId: input.historyId, expectedVersion: input.expectedVersion }),
  });
  return callCampusApi(action, forward);
}
