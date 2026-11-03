import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";

export async function GET() {
  try {
    const db = await getDatabase();
    if (!db) return NextResponse.json({ ok: false, storage: "unconfigured", missing: ["MONGODB_URI"] }, { status: 503 });
    await db.command({ ping: 1 });
    return NextResponse.json({ ok: true, storage: "mongodb" });
  } catch {
    return NextResponse.json({ ok: false, storage: "unavailable" }, { status: 503 });
  }
}
