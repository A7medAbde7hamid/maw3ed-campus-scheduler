import { callCampusApiWith } from "@/lib/campus-api";

// One route for the two org screens: the body says whether this is a department
// or a study group, and the edge function owns the validation and the audit row.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const action = body?.kind === "group" ? "group-save" : "department-save";
  return callCampusApiWith(action, body as Record<string, unknown>);
}
