"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, History, LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import "../../approvals/review.css";

type Entry = { id: number; at: string; action: string; target: string | null; actor: string; role: string | null };
const labels: Record<string, string> = {
  "session-add": "إضافة موعد", "session-edit": "تعديل موعد", "session-delete": "حذف موعد", "session-bulk": "تعديلات أخرى",
  "schedule-submit": "إرسال للمراجعة", "schedule-approve": "اعتماد رئيس القسم", "schedule-return": "إرجاع للمسودة", "schedule-publish": "نشر للطلاب",
  "account-create": "إنشاء حساب", "account-update": "تعديل حساب", "account-enable": "تفعيل حساب", "account-disable": "تعطيل حساب", "account-password-reset": "إعادة تعيين كلمة المرور",
  "settings-save": "تغيير بداية الأسبوع الأول", "session-online": "تحويل موعد أونلاين", "session-onsite": "إرجاع موعد لقاعته", "demo-cleanup": "حذف بيانات تجريبية", "account-email-confirm": "تأكيد بريد حساب يدويًا", "account-email-resend": "إعادة إرسال رسالة تأكيد", "maintenance-delete": "حذف فترة صيانة", "students-export": "تصدير بيانات الطلاب", "national-id-reveal": "عرض بيانات طالب",
  "data-fix": "تصحيح بيانات", "data-seed": "بيانات تجريبية",
  "session-published-edit": "تعديل موعد منشور", "room-update": "تعديل بيانات قاعة", "room-create": "إضافة قاعة",
  "maintenance-create": "إضافة صيانة", "schedule-restore": "رجوع لنسخة سابقة", "schedule-archive-restore": "استعادة من الأرشيف", "archive-create": "أرشفة الجدول", "archive-restore": "استعادة من الأرشيف", "archive-delete": "حذف نسخة أرشيف",
  "schedule-department_review": "مراجعة القسم", "schedule-coordinator_review": "المراجعة العامة",
  "schedule-import": "استيراد ملف", "students-mask-backfill": "تشفير أرقام الطلاب",
};
const roles: Record<string, string> = { system_admin: "مسؤول النظام", department_head: "رئيس قسم", schedule_coordinator: "منسق", schedule_creator: "منشئ جدول", department_officer: "مسؤول قسم", student: "طالب" };

export default function ChangeLogPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  const [build, setBuild] = useState("");
  const user = session?.user as ({ campusRole?: string } | undefined);
  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (user?.campusRole !== "system_admin") router.replace("/"); }, [isPending, router, session, user?.campusRole]);
  useEffect(() => {
    if (!session || user?.campusRole !== "system_admin") return;
    fetch("/api/version").then((r) => r.json()).then((d) => setBuild(String(d?.short ?? ""))).catch(() => setBuild(""));
    fetch("/api/admin/changelog").then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error ?? "تعذر التحميل"); setRows(d as Entry[]); }).catch((e) => setError(e.message));
  }, [session, user?.campusRole]);
  if (isPending || !session || user?.campusRole !== "system_admin") return <main className="auth-loading">جارٍ التحقق من الصلاحية…</main>;
  return <main className="review-shell" dir="rtl">
    <header><a href="/" className="review-brand"><span className="review-mark"><Check size={18} /></span><b>مَوعد</b></a><span>سجل التعديلات · مسؤول النظام</span><button onClick={() => authClient.signOut().then(() => router.replace("/login"))}><LogOut size={16} /> خروج</button></header>
    <section className="review-intro"><span>من عدّل ماذا ومتى</span><h1>سجل التعديلات.</h1><p>آخر 200 عملية على الجداول والحسابات والإعدادات.{build && <> · الإصدار <code>{build}</code></>}</p></section>
    {error && <p className="review-message">{error}</p>}
    <section className="review-list"><div className="review-list-head"><h2>العمليات الأخيرة</h2><span>{rows?.length ?? 0} عملية</span></div>
      {(rows ?? []).map((row) => <article key={row.id}><div className="review-class"><strong>{labels[row.action] ?? row.action}</strong><span>{row.target ?? ""}</span></div><div className="review-instructor"><b>{row.actor}</b><small>{row.role ? roles[row.role] ?? row.role : ""}</small></div><div className="review-instructor"><small dir="ltr">{new Date(row.at).toLocaleString("ar-EG", { timeZone: "Africa/Cairo", dateStyle: "medium", timeStyle: "short" })}</small></div></article>)}
      {rows && !rows.length && <div className="review-empty"><History size={24} /><b>لا توجد عمليات مسجلة بعد</b></div>}
    </section>
  </main>;
}
