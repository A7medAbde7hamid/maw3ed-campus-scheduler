import { callCampusApi } from "@/lib/campus-api";

// Admin-only: run a session online while its room is closed.
export async function POST(request: Request) { return callCampusApi("session-online", request); }
