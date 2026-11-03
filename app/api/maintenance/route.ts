import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { requireRoles } from "@/lib/request-auth";
import { demoData } from "@/lib/demo-data";
import type { ScheduleData } from "@/lib/types";

export async function POST(request: Request) {
  const access = await requireRoles("system_admin", "schedule_coordinator");
  if (!access.user) return NextResponse.json({ error: "سجّل الدخول بصلاحية مسؤول النظام أو مسؤول الجدول." }, { status: access.status });
  const { roomId, startDate, endDate, reason } = await request.json().catch(() => ({})) as { roomId?: string; startDate?: string; endDate?: string; reason?: string };
  const startDateText = startDate ?? ""; const endDateText = endDate ?? "";
  const start = new Date(`${startDateText}T00:00:00`); const end = new Date(`${endDateText}T23:59:59`);
  if (!roomId || !/^\d{4}-\d{2}-\d{2}$/.test(startDateText) || !/^\d{4}-\d{2}-\d{2}$/.test(endDateText) || Number.isNaN(start.valueOf()) || Number.isNaN(end.valueOf()) || end < start || end.getTime() - start.getTime() > 366 * 86400000 || !reason?.trim()) return NextResponse.json({ error: "أدخل القاعة وفترة صيانة صحيحة لا تتجاوز سنة وسببًا واضحًا." }, { status: 400 });
  const db = await getDatabase();
  if (!db) return NextResponse.json({ error: "قاعدة بيانات الكلية غير مربوطة بعد." }, { status: 503 });
  const collection = db.collection<ScheduleData>("schedules");
  const saved = await collection.findOne({ _id: "current" } as never);
  const data = saved ?? { ...demoData };
  const room = data.rooms.find((item) => item.id === roomId);
  if (!room) return NextResponse.json({ error: "القاعة غير موجودة." }, { status: 404 });
  const record = { id: crypto.randomUUID(), startDate: startDateText, endDate: endDateText, reason: reason.trim(), recordedBy: access.user.name };
  const today = new Date().toISOString().slice(0, 10);
  const updatedRoom = { ...room, state: startDateText <= today && endDateText >= today ? "maintenance" as const : "available" as const, note: record.reason, maintenance: [...(room.maintenance ?? []), record] };
  const updated = { ...data, rooms: data.rooms.map((item) => item.id === roomId ? updatedRoom : item) };
  await collection.replaceOne({ _id: "current" } as never, updated as never, { upsert: true });
  const affected = data.sessions.filter((session) => session.roomId === roomId && (() => {
    for (const date = new Date(start); date <= end; date.setDate(date.getDate() + 1)) {
      const weekday = date.getDay();
      if (weekday === session.day) return true;
    }
    return false;
  })()).map((session) => ({ title: session.title, course: session.course, day: session.day, start: session.start, end: session.end, departmentId: session.departmentId }));
  return NextResponse.json({ saved: true, maintenance: record, affected, warning: affected.length ? "يوجد مواعيد مسجلة على القاعة ضمن فترة الصيانة." : null }, { status: 201 });
}
