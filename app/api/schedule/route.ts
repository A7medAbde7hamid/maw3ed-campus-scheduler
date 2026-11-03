import { NextResponse } from "next/server";
import { demoData } from "@/lib/demo-data";
import { getDatabase } from "@/lib/mongodb";
import type { ScheduleData } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  try {
    const db = await getDatabase();
    if (!db) return NextResponse.json({ ...demoData, storage: "demo" });
    const saved = await db.collection<ScheduleData>("schedules").findOne({ _id: "current" } as never);
    return NextResponse.json({ ...(saved ?? demoData), storage: saved ? "mongodb" : "mongodb-seed" });
  } catch {
    return NextResponse.json({ ...demoData, storage: "demo-fallback" });
  }
}

export async function PUT(request: Request) {
  const db = await getDatabase();
  if (!db) return NextResponse.json({ error: "MongoDB is not configured. Changes are available in this browser demo only." }, { status: 503 });
  const payload = await request.json() as ScheduleData;
  if (!payload || !Array.isArray(payload.rooms) || !Array.isArray(payload.sessions) || !Array.isArray(payload.departments)) {
    return NextResponse.json({ error: "بيانات الجدول غير مكتملة." }, { status: 400 });
  }
  await db.collection<ScheduleData>("schedules").replaceOne({ _id: "current" } as never, payload as never, { upsert: true });
  return NextResponse.json({ saved: true, storage: "mongodb" });
}
