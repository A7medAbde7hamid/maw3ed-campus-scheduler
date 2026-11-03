import { callCampusApi } from "@/lib/campus-api";

export async function POST(request: Request) { return callCampusApi("maintenance-create", request); }
