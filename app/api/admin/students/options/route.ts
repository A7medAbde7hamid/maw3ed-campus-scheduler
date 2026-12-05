import { callCampusApi } from "@/lib/campus-api";

export async function GET() { return callCampusApi("students-options"); }
