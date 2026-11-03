import { callPublicCampusApi } from "@/lib/campus-api";

export async function GET() { return callPublicCampusApi("setup-status"); }
