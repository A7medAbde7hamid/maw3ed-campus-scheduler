"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileText, ShieldCheck, Users } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import "../../login/login.css";
import "./students.css";

type Student = { id: string; name: string; email: string; nationalId?: string; nationalIdMasked?: string; studentCode: string; department: string; year: number | null; section: number | null; bigGroup: number | null; registeredAt: string };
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
  const rows = useMemo(() => (students ?? []).filter((s) => `${s.name} ${s.email} ${s.studentCode} ${s.department}`.toLowerCase().includes(query.toLowerCase())), [students, query]);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  async function reveal(id: string) {
    if (revealed[id]) { setRevealed(({ [id]: _drop, ...rest }) => rest); return; }
    const r = await fetch("/api/admin/students/reveal", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    if (r.ok) { const d = await r.json(); setRevealed((prev) => ({ ...prev, [id]: d.nationalId })); setTimeout(() => setRevealed(({ [id]: _drop, ...rest }) => rest), 30000); }
  }
  // Neutralise spreadsheet formulas: cells starting with = + - @ tab or CR get a leading apostrophe.
  const safe = (v: unknown) => { const t = String(v ?? ""); return /^[=+\-@\t\r]/.test(t) ? `'${t}` : t; };
  async function exportCsv() {
    const r = await fetch("/api/admin/students", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ full: true }) });
    if (!r.ok) { setError("تعذر التصدير."); return; }
    const all: Student[] = await r.json(); const ids = new Set(rows.map((x) => x.id));
    const head = ["الاسم", "البريد", "الرقم القومي", "كود الطالب", "القسم", "الفرقة", "المجموعة الكبيرة", "السكشن", "تاريخ التسجيل"];
    const cell = (v: unknown) => `"${safe(v).replace(/"/g, '""')}"`;
    const body = all.filter((x) => ids.has(x.id)).map((s) => [s.name, s.email, s.nationalId ? `'${s.nationalId}` : "", s.studentCode, s.department, s.year ? yearNames[s.year] : "", s.bigGroup ?? "", s.section ?? "", s.registeredAt.slice(0, 10)].map(cell).join(","));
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
      {rows.map((s, i) => <tr key={s.id}><td>{i + 1}</td><td>{s.name}</td><td dir="ltr">{s.email}</td><td dir="ltr">{s.nationalIdMasked ? <>{revealed[s.id] ?? s.nationalIdMasked} <button type="button" className="no-print" onClick={() => reveal(s.id)} aria-label="إظهار أو إخفاء الرقم القومي">{revealed[s.id] ? "إخفاء" : "إظهار"}</button></> : "—"}</td><td dir="ltr">{s.studentCode || "—"}</td><td>{s.department}</td><td>{s.year ? yearNames[s.year] : "—"}</td><td>{s.bigGroup ?? "—"}</td><td>{s.section ?? "—"}</td></tr>)}
      {students && !rows.length && <tr><td colSpan={9} className="students-empty">لا يوجد طلاب مسجلون بعد.</td></tr>}
    </tbody></table></div>
  </main>;
}
