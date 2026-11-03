import { callCampusApi } from "@/lib/campus-api";

export async function GET() { return callCampusApi("schedule-get"); }
export async function PUT(request: Request) { return callCampusApi("schedule-save", request); }
export async function PATCH(request: Request) { return callCampusApi("schedule-transition", request); }
