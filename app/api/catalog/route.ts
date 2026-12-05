import { callCampusApi, callCampusApiWith } from "@/lib/campus-api";

// Lecturers and courses: the body says which one, the edge function validates,
// writes and audits it.
export async function GET() { return callCampusApi("catalog-list"); }
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const action = body?.kind === "course" ? "course-save" : body?.kind === "import" ? "catalog-import" : "lecturer-save";
  return callCampusApiWith(action, body as Record<string, unknown>);
}
