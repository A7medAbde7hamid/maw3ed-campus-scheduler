import { callCampusApi } from "@/lib/campus-api";

export async function GET() { return callCampusApi("accounts-list"); }
export async function POST(request: Request) { return callCampusApi("account-create", request); }
export async function PATCH(request: Request) { return callCampusApi("account-update", request); }
