import { callCampusApi } from "@/lib/campus-api";

// The bell reads the caller's own notifications; the edge function scopes the
// query by the signed-in user, so no recipient id travels from the browser.
export async function GET() { return callCampusApi("notifications-list"); }
export async function POST(request: Request) { return callCampusApi("notifications-read", request); }
