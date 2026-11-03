import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { requireRoles } from "@/lib/request-auth";
import { demoData } from "@/lib/demo-data";
import type { ScheduleData } from "@/lib/types";

export async function POST(request: Request) {
  const access = await requireRoles("system_admin");
  if (!access.user) return NextResponse.json({ error: "إضافة الأماكن لمسؤول النظام فقط." }, { status: access.status });
  const { id, name, building, capacity } = await request.json().catch(() => ({})) as { id?: string; name?: string; building?: string; capacity?: number };
  const safeId = id?.trim().toUpperCase();
  if (!safeId || !name?.trim() || !["A", "G", "D", "F", "C"].includes(building ?? "") || (capacity !== undefined && (!Number.isInteger(capacity) || capacity < 1 || capacity > 2000))) return NextResponse.json({ error: "أدخل رقم القاعة واسمها ومبنى صحيحًا وسعة منطقية." }, { status: 400 });
  const db = await getDatabase();
  if (!db) return NextResponse.json({ error: "قاعدة البيانات غير متاحة." }, { status: 503 });
  const collection = db.collection<ScheduleData>("schedules");
  const saved = await collection.findOne({ _id: "current" } as never);
  const data = saved ?? { ...demoData };
  if (data.rooms.some((room) => room.id.toUpperCase() === safeId)) return NextResponse.json({ error: "رقم القاعة مستخدم بالفعل." }, { status: 409 });
  const room = { id: safeId, name: name.trim(), building: building!, capacity, state: "available" as const };
  await collection.replaceOne({ _id: "current" } as never, { ...data, rooms: [...data.rooms, room] } as never, { upsert: true });
  return NextResponse.json({ room }, { status: 201 });
}
