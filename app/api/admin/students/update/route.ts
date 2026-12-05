import { callCampusApi } from "@/lib/campus-api";

export async function PATCH(request: Request) { return callCampusApi("student-update", request); }
