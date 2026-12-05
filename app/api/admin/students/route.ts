import { callCampusApi, callCampusApiWith } from "@/lib/campus-api";

// GET narrows and pages on the server: the query string is the filter.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return callCampusApiWith("students-list", Object.fromEntries(params.entries()));
}
// POST with { full: true } is the audited export that returns decrypted national IDs.
export async function POST(request: Request) { return callCampusApi("students-list", request); }
