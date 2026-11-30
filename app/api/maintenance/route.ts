import { callCampusApi } from "@/lib/campus-api";

export async function POST(request: Request) { return callCampusApi("maintenance-create", request); }
export async function DELETE(request: Request) { return callCampusApi("maintenance-delete", request); }
