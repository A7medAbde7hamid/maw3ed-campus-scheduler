import { NextResponse } from "next/server";
import { demoData } from "@/lib/demo-data";
import { getDatabase, hasMongoConfiguration } from "@/lib/mongodb";
import { currentUser, requireRoles } from "@/lib/request-auth";
import { findConflicts } from "@/lib/conflicts";
import type { ScheduleData, Session } from "@/lib/types";

export const runtime = "nodejs";
const collectionName = "schedules";

export async function GET() {
  if (!hasMongoConfiguration()) return NextResponse.json({ error: "قاعدة بيانات الكلية غير مربوطة بعد." }, { status: 503 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "سجّل الدخول أولًا." }, { status: 401 });
  const db = await getDatabase();
  if (!db) return NextResponse.json({ error: "قاعدة البيانات غير متاحة." }, { status: 503 });
  const saved = await db.collection<ScheduleData>(collectionName).findOne({ _id: "current" } as never);
  const data = saved ?? { ...demoData };
  const today = new Date().toISOString().slice(0, 10);
  data.rooms = data.rooms.map((room) => room.maintenance?.length ? {
    ...room,
    state: room.maintenance.some((record) => record.startDate <= today && record.endDate >= today) ? "maintenance" : "available",
  } : room);
  if (user.campusRole === "student") {
    return NextResponse.json({ ...data, sessions: data.sessions.filter((item) => item.status === "published" && (!user.departmentId || item.departmentId === user.departmentId) && (!user.groupId || item.groupId === user.groupId)), storage: saved ? "mongodb" : "mongodb-seed" });
  }
  if (user.campusRole === "department_head") {
    return NextResponse.json({ ...data, sessions: data.sessions.filter((item) => item.departmentId === user.departmentId), storage: saved ? "mongodb" : "mongodb-seed" });
  }
  return NextResponse.json({ ...data, storage: saved ? "mongodb" : "mongodb-seed" });
}

export async function PUT(request: Request) {
  const access = await requireRoles("system_admin", "schedule_coordinator");
  if (!access.user) return NextResponse.json({ error: access.status === 401 ? "سجّل الدخول أولًا." : "ليس لديك صلاحية تعديل الجداول." }, { status: access.status });
  const db = await getDatabase();
  if (!db) return NextResponse.json({ error: "قاعدة بيانات الكلية غير مربوطة بعد." }, { status: 503 });
  const payload = await request.json().catch(() => null) as ScheduleData | null;
  if (!payload || !Array.isArray(payload.rooms) || !Array.isArray(payload.sessions) || !Array.isArray(payload.departments) || !Array.isArray(payload.groups)) {
    return NextResponse.json({ error: "بيانات الجدول غير مكتملة." }, { status: 400 });
  }
  const saved = await db.collection<ScheduleData>(collectionName).findOne({ _id: "current" } as never);
  const current = saved ?? { ...demoData };
  const identifiers = new Set<string>();
  const invalidSession = payload.sessions.some((session) => {
    if (!session.id || identifiers.has(session.id)) return true;
    identifiers.add(session.id);
    const roomExists = payload.rooms.some((room) => room.id === session.roomId);
    const departmentExists = payload.departments.some((department) => department.id === session.departmentId);
    const group = payload.groups.find((candidate) => candidate.id === session.groupId);
    return !session.title?.trim() || !session.course?.trim() || !roomExists || !departmentExists || !group || group.departmentId !== session.departmentId || !Number.isInteger(session.day) || session.day < 0 || session.day > 4 || !Number.isFinite(session.start) || !Number.isFinite(session.end) || session.start < 8 || session.end > 22 || session.end <= session.start || !["محاضرة", "سكشن", "معمل"].includes(session.type);
  });
  if (invalidSession) return NextResponse.json({ error: "تحقق من المادة والقسم والمجموعة والقاعة والوقت، وتأكد من عدم تكرار رقم الموعد." }, { status: 400 });
  if (access.user.campusRole === "schedule_coordinator") {
    if (!access.user.departmentId) return NextResponse.json({ error: "حسابك غير مرتبط بقسم." }, { status: 403 });
    const theirs = current.sessions.filter((item) => item.departmentId !== access.user.departmentId);
    const attemptedOthers = payload.sessions.filter((item) => item.departmentId !== access.user.departmentId);
    if (JSON.stringify(theirs) !== JSON.stringify(attemptedOthers)) return NextResponse.json({ error: "يمكنك تعديل جدول قسمك فقط." }, { status: 403 });
    const mine = payload.sessions.filter((item) => item.departmentId === access.user.departmentId).map((item) => ({ ...item, status: "draft" as const }));
    const conflicts = mine.flatMap((session) => findConflicts(session, payload.sessions, payload.rooms).map((issue) => ({ session: session.title, issue: issue.message })));
    if (conflicts.length) return NextResponse.json({ error: "لا يمكن حفظ موعد يتعارض مع حجز أو صيانة.", conflicts }, { status: 409 });
    const merged = { ...current, sessions: [...theirs, ...mine], published: false };
    await db.collection<ScheduleData>(collectionName).replaceOne({ _id: "current" } as never, merged as never, { upsert: true });
    return NextResponse.json({ saved: true, storage: "mongodb" });
  }
  const conflicts = payload.sessions.flatMap((session) => findConflicts(session, payload.sessions.filter((other) => other.id !== session.id), payload.rooms).map((issue) => ({ session: session.title, issue: issue.message })));
  if (conflicts.length) return NextResponse.json({ error: "أصلح تعارضات الجدول قبل الحفظ.", conflicts }, { status: 409 });
  const invalidTransitions = payload.sessions.some((session) => session.status === "published" && current.sessions.find((old) => old.id === session.id)?.status !== "approved" && current.sessions.find((old) => old.id === session.id)?.status !== "published");
  if (invalidTransitions) return NextResponse.json({ error: "يجب اعتماد الجدول من رئيس القسم قبل نشره." }, { status: 409 });
  await db.collection<ScheduleData>(collectionName).replaceOne({ _id: "current" } as never, { ...payload, published: false } as never, { upsert: true });
  return NextResponse.json({ saved: true, storage: "mongodb" });
}

export async function PATCH(request: Request) {
  const body = await request.clone().json().catch(() => ({})) as { action?: string };
  const access = body.action === "submit" ? await requireRoles("schedule_coordinator", "system_admin") : await requireRoles("department_head", "system_admin");
  if (!access.user) return NextResponse.json({ error: access.status === 401 ? "سجّل الدخول أولًا." : "هذه الخطوة متاحة لرئيس القسم أو مسؤول النظام." }, { status: access.status });
  const db = await getDatabase();
  if (!db) return NextResponse.json({ error: "قاعدة بيانات الكلية غير مربوطة بعد." }, { status: 503 });
  const { action, sessionIds, note } = await request.json().catch(() => ({})) as { action?: string; sessionIds?: string[]; note?: string };
  if (!Array.isArray(sessionIds) || !sessionIds.length || !["submit", "approve", "publish", "return"].includes(action ?? "")) return NextResponse.json({ error: "طلب اعتماد غير مكتمل." }, { status: 400 });
  const collection = db.collection<ScheduleData>(collectionName);
  const current = await collection.findOne({ _id: "current" } as never);
  const data = current ?? { ...demoData };
  const allowedStatus = action === "submit" ? "draft" : action === "approve" ? "submitted" : action === "publish" ? "approved" : "submitted";
  if (action === "publish" && access.user.campusRole !== "system_admin") return NextResponse.json({ error: "النشر النهائي لمسؤول النظام." }, { status: 403 });
  if (action === "submit" && access.user.campusRole !== "schedule_coordinator" && access.user.campusRole !== "system_admin") return NextResponse.json({ error: "إرسال الجدول للمراجعة لمسؤول الجدول." }, { status: 403 });
  const selected = data.sessions.filter((s) => sessionIds.includes(s.id));
  if (selected.length !== sessionIds.length || selected.some((s) => s.status !== allowedStatus || (access.user.campusRole !== "system_admin" && s.departmentId !== access.user.departmentId))) {
    return NextResponse.json({ error: "بعض المواعيد خارج قسمك أو حالتها لا تسمح بهذه الخطوة." }, { status: 409 });
  }
  if (action === "publish") {
    const conflicts = selected.flatMap((session) => findConflicts(session, data.sessions.filter((other) => other.id !== session.id), data.rooms).map((issue) => issue.message));
    if (conflicts.length) return NextResponse.json({ error: "يوجد تعارض قبل النشر.", conflicts }, { status: 409 });
  }
  if (action === "approve") {
    const conflicts = selected.flatMap((session) => findConflicts(session, data.sessions.filter((other) => other.id !== session.id), data.rooms).map((issue) => issue.message));
    if (conflicts.length) return NextResponse.json({ error: "يوجد تعارض أو صيانة مؤثرة؛ لا يمكن اعتماد الجدول.", conflicts }, { status: 409 });
  }
  const next = data.sessions.map((session) => !sessionIds.includes(session.id) ? session : action === "submit" ? { ...session, status: "submitted" as const, submittedBy: access.user?.name } : action === "approve" ? { ...session, status: "approved" as const, approvedBy: access.user?.name } : action === "return" ? { ...session, status: "draft" as const, note } : { ...session, status: "published" as const });
  const updated = { ...data, sessions: next, published: action === "publish" ? next.every((session) => session.status === "published") : data.published };
  await collection.replaceOne({ _id: "current" } as never, updated as never, { upsert: true });
  return NextResponse.json({ saved: true, action });
}
