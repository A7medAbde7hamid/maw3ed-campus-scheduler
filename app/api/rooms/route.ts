import { callCampusApi } from "@/lib/campus-api";

export async function POST(request: Request) { return callCampusApi("room-create", request); }
