import { callCampusApi } from "@/lib/campus-api";

// Admin-only: accounts that signed up but never got a profile (stuck at email confirmation or at the roster code).
export async function GET() { return callCampusApi("pending-registrations"); }
