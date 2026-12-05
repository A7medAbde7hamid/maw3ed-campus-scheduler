import { NextResponse } from "next/server";
import { callPublicCampusApiWith } from "@/lib/campus-api";

// Public: the first-admin form asks whether this address may create the initial
// administrator. The answer comes from the server, and the server re-checks it
// again when the account is actually created.
export async function POST(request: Request) {
  const input = await request.json().catch(() => ({}));
  const email = typeof input.email === "string" ? input.email.slice(0, 254) : "";
  return callPublicCampusApiWith("bootstrap-check", { email });
}
