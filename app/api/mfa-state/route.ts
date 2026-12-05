import { callCampusApi } from "@/lib/campus-api";

// The flag the server checks before a privileged call. It can only be turned on
// by a session that already passed the authenticator code.
export async function POST(request: Request) { return callCampusApi("mfa-state", request); }
