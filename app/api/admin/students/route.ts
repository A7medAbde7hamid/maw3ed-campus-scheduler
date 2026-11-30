import { callCampusApi } from "@/lib/campus-api";

export async function GET() { return callCampusApi("students-list"); }
// POST with { full: true } is the audited export that returns decrypted national IDs.
export async function POST(request: Request) { return callCampusApi("students-list", request); }
