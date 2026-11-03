import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getDatabase } from "@/lib/mongodb";
import { requireRoles } from "@/lib/request-auth";
import { demoData } from "@/lib/demo-data";
import type { CampusRole } from "@/lib/auth";

const allowedRoles: CampusRole[] = ["system_admin", "department_head", "schedule_coordinator", "student"];

export async function GET() {
  const access = await requireRoles("system_admin");
  if (!access.user) return NextResponse.json({ error: "هذه الصفحة لمسؤول النظام فقط." }, { status: access.status });
  const db = await getDatabase();
  if (!db) return NextResponse.json({ error: "قاعدة البيانات غير متاحة." }, { status: 503 });
  const users = await db.collection("user").find({}, { projection: { name: 1, email: 1, campusRole: 1, departmentId: 1, groupId: 1, active: 1 } }).toArray();
  return NextResponse.json(users.map(({ _id, ...user }) => ({ id: String(_id), ...user })));
}

export async function POST(request: Request) {
  const access = await requireRoles("system_admin");
  if (!access.user) return NextResponse.json({ error: "هذه العملية لمسؤول النظام فقط." }, { status: access.status });
  const body = await request.json().catch(() => null) as { name?: string; email?: string; password?: string; campusRole?: CampusRole; departmentId?: string; groupId?: string } | null;
  if (!body?.name?.trim() || !body.email?.includes("@") || !body.password || body.password.length < 12 || !body.campusRole || !allowedRoles.includes(body.campusRole)) {
    return NextResponse.json({ error: "أدخل الاسم والبريد وكلمة مرور من ١٢ حرفًا واختر دورًا صحيحًا." }, { status: 400 });
  }
  const db = await getDatabase();
  if (!db) return NextResponse.json({ error: "قاعدة البيانات غير متاحة." }, { status: 503 });
  const schedule = await db.collection("schedules").findOne({ _id: "current" } as never) as typeof demoData | null;
  const departments = schedule?.departments ?? demoData.departments;
  const groups = schedule?.groups ?? demoData.groups;
  if (["department_head", "schedule_coordinator"].includes(body.campusRole) && !departments.some((department) => department.id === body.departmentId)) return NextResponse.json({ error: "اختر قسمًا صحيحًا لهذا الدور." }, { status: 400 });
  if (body.campusRole === "student" && !groups.some((group) => group.id === body.groupId)) return NextResponse.json({ error: "اختر مجموعة دراسية صحيحة للطالب." }, { status: 400 });
  if (["department_head", "schedule_coordinator"].includes(body.campusRole)) {
    const duplicate = await db.collection("user").findOne({ campusRole: body.campusRole, departmentId: body.departmentId, active: { $ne: false } });
    if (duplicate) return NextResponse.json({ error: "يوجد بالفعل حساب نشط بهذا الدور لهذا القسم." }, { status: 409 });
  }
  const created = await auth.api.createUser({
    body: { name: body.name.trim(), email: body.email.trim().toLowerCase(), password: body.password, role: body.campusRole === "system_admin" ? "admin" : "user" },
    headers: await headers(),
  });
  await db.collection("user").updateOne({ email: created.user.email.toLowerCase() }, { $set: { campusRole: body.campusRole, departmentId: body.departmentId, groupId: body.groupId, active: true } });
  return NextResponse.json({ created: true, user: { id: created.user.id, name: created.user.name, email: created.user.email, campusRole: body.campusRole, departmentId: body.departmentId, groupId: body.groupId } }, { status: 201 });
}
