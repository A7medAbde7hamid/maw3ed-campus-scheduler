import { callCampusApi } from "@/lib/campus-api";

export async function POST(request: Request) { return callCampusApi("students-reveal", request); }
