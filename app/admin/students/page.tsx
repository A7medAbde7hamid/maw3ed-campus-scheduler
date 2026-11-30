"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileText, ShieldCheck, Users } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import "../../login/login.css";
import "./students.css";

type Student = { id: string; name: string; email: string; nationalId: string; studentCode: string; department: string; year: number | null; section: number | null; bigGroup: number | null; registeredAt: string };
const yearNames: Record<number, string> = { 1: "الأولى", 2: "الثانية", 3: "الثالثة", 4: "الرابعة" };

export default function StudentsAdminPage() {
  const router = useRouter(); const { data: session, isPending } = authClient.useSession();
  const user = session?.user as { campusRole?: string } | undefined;
  const [students, setStudents] = useState<Student[] | null>(null); const [error, setError] = useState(""); const [query, setQuery] = useState("");
  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (user?.campusRole !== "system_admin") router.replace("/"); }, [isPending, router, session, user?.campusRole]);
  useEffect(() => {
    if (user?.campusRole !== "system_admin") return;
    fetch("/api/admin/students", { cache: "no-store" }).then(async (r) => { if (!r.ok) { setError("تعذر تحميل الطلاب."); return; } setStudents(await r.json()); }).catch(() => setError("تعذر الاتصال."));
  }, [user?.campusRole]);
  const rows = useMemo(() => (students ?? []).filter((s) => `${s.name} ${s.email} ${s.studentCode} ${s.nationalId} ${s.department}`.toLowerCase().includes(query.toLowerCase())), [students, query]);
  function exportCsv() {
    const head = ["الاسم", "البريد", "الرقم القومي", "كود الطالب", "القسم", "الفرقة", "المجموعة الكبيرة", "السكشن", "تاريخ التسجيل"];
    const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const body = rows.map((s) => [s.name, s.email, `'${s.nationalId}`, s.studentCode, s.department, s.year ? yearNames[s.year] : "", s.bigGroup ?? "", s.section ?? "", s.registeredAt.slice(0, 10)].map(cell).join(","));
    const blob = new Blob(["\ufeff" + [head.map(cell).join(","), ...body].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "maw3ed-students.csv"; a.click(); URL.revokeObjectURL(a.href);
  }
  if (isPending || !session || user?.campusRole !== "system_admin") return <main className="auth-loading">جارٍ التحقق من الصلاحية…</main>;
  return <main className="students-page" dir="rtl">
    <header className="students-head no-print"><div><span className="students-kicker"><ShieldCheck size={14}/> بيانات حساسة · لمسؤول النظام فقط</span><h1><Users size={22}/> الطلاب المسجلون</h1><p>{students ? `${rows.length} من ${students.length} طالب` : "جارٍ التحميل…"}</p></div>
      <div className="students-actions"><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="بحث بالاسم أو الكود أو القسم"/><button type="button" onClick={() => window.print()}><FileText size={16}/> تصدير PDF</button><button type="button" className="secondary" onClick={exportCsv}><Download size={16}/> CSV</button><a href="/">رجوع للوحة</a></div></header>
    <div className="print-title">مَوعد · الطلاب المسجلون · {new Date().toLocaleDateString("ar-EG")}</div>
    {error && <p className="login-message">{error}</p>}
    <div className="students-wrap"><table className="students-table"><thead><tr><th>#</th><th>الاسم</th><th>البريد</th><th>الرقم القومي</th><th>كود الطالب</th><th>القسم</th><th>الفرقة</th><th>المجموعة الكبيرة</th><th>السكشن</th></tr></thead><tbody>
      {rows.map((s, i) => <tr key={s.id}><td>{i + 1}</td><td>{s.name}</td><td dir="ltr">{s.email}</td><td dir="ltr">{s.nationalId || "—"}</td><td dir="ltr">{s.studentCode || "—"}</td><td>{s.department}</td><td>{s.year ? yearNames[s.year] : "—"}</td><td>{s.bigGroup ?? "—"}</td><td>{s.section ?? "—"}</td></tr>)}
      {students && !rows.length && <tr><td colSpan={9} className="students-empty">لا يوجد طلاب مسجلون بعد.</td></tr>}
    </tbody></table></div>
  </main>;
}
