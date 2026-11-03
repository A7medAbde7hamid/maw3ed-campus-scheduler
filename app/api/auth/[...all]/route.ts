import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { hasMongoConfiguration } from "@/lib/mongodb";
import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";

const handler = toNextJsHandler(auth);
function unavailable() {
  return NextResponse.json({ error: "تسجيل الدخول يحتاج إعداد قاعدة بيانات الكلية أولًا." }, { status: 503 });
}
export const GET = (request: Request) => hasMongoConfiguration() ? handler.GET(request) : unavailable();
export async function POST(request: Request) {
  if (!hasMongoConfiguration()) return unavailable();
  const path = new URL(request.url).pathname;
  if (path.endsWith("/sign-up/email")) {
    const token = process.env.INITIAL_ADMIN_SETUP_TOKEN;
    const db = await getDatabase();
    if (!token || request.headers.get("x-campus-setup-token") !== token || !db) {
      return NextResponse.json({ error: "إنشاء الحسابات متاح لمسؤول النظام فقط." }, { status: 403 });
    }
    const userCount = await db.collection("user").countDocuments();
    if (userCount > 0) return NextResponse.json({ error: "تم إعداد مسؤول النظام بالفعل. يضيف المسؤول بقية الحسابات." }, { status: 403 });
    const locks = db.collection<{ _id: string; createdAt: Date }>("setupLocks");
    try { await locks.insertOne({ _id: "initial-admin", createdAt: new Date() }); }
    catch { return NextResponse.json({ error: "إعداد مسؤول النظام جارٍ بالفعل أو اكتمل." }, { status: 409 }); }
    const input = await request.json().catch(() => null);
    if (!input || typeof input.name !== "string" || typeof input.email !== "string" || typeof input.password !== "string" || input.password.length < 12) {
      await locks.deleteOne({ _id: "initial-admin" });
      return NextResponse.json({ error: "أدخل الاسم والبريد وكلمة مرور من ١٢ حرفًا على الأقل." }, { status: 400 });
    }
    const bootstrapRequest = new Request(request.url, {
      method: "POST", headers: new Headers({ ...Object.fromEntries(request.headers), "content-type": "application/json" }),
      body: JSON.stringify({ name: input.name, email: input.email, password: input.password }),
    });
    const response = await handler.POST(bootstrapRequest);
    if (response.ok) {
      await db.collection("user").updateOne({ email: input.email.trim().toLowerCase() }, { $set: { campusRole: "system_admin", role: "admin", active: true } });
    } else {
      await locks.deleteOne({ _id: "initial-admin" });
    }
    return response;
  }
  return handler.POST(request);
}
