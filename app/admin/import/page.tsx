"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, FileUp, LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { CSV_TEMPLATE, parseImportCsv } from "@/lib/csv-import";
import type { ScheduleData } from "@/lib/types";
import "../../approvals/review.css";

export default function ImportPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user as ({ campusRole?: string } | undefined);
  const [data, setData] = useState<ScheduleData | null>(null);
  const [csv, setCsv] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // Stable per-visit prefix for generated row ids, so the preview stays pure.
  const [idBase] = useState(() => Date.now().toString(36));
  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (user?.campusRole !== "system_admin") router.replace("/"); }, [isPending, router, session, user?.campusRole]);
  useEffect(() => { if (!session || user?.campusRole !== "system_admin") return; fetch("/api/schedule").then((r) => r.json()).then((d) => setData(d as ScheduleData)).catch(() => setMessage("تعذر تحميل الجدول الحالي.")); }, [session, user?.campusRole]);

  const parsed = useMemo(() => (data ? parseImportCsv(csv, data, idBase) : []), [csv, data, idBase]);
  const valid = parsed.filter((p) => p.session);

  async function doImport() {
    if (!data || !valid.length) return;
    setBusy(true); setMessage("");
    const r = await fetch("/api/schedule", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...data, sessions: [...data.sessions, ...valid.map((p) => p.session!)], published: false }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMessage(d.error ?? "تعذر الاستيراد."); return; }
    setMessage(`تم استيراد ${valid.length} موعد كمسودة. أرسلها للمراجعة من حساب المنسق.`); setCsv("");
    fetch("/api/schedule").then((x) => x.json()).then((x) => setData(x as ScheduleData));
  }
  if (isPending || !session || user?.campusRole !== "system_admin") return <main className="auth-loading">جارٍ التحقق من الصلاحية…</main>;
  return <main className="review-shell" dir="rtl">
    <header><a href="/" className="review-brand"><span className="review-mark"><Check size={18} /></span><b>مَوعد</b></a><span>استيراد مواعيد CSV · مسؤول النظام</span><button onClick={() => authClient.signOut().then(() => router.replace("/login"))}><LogOut size={16} /> خروج</button></header>
    <section className="review-intro"><span>رفع جدول جاهز</span><h1>استيراد من ملف CSV.</h1><p>كل صف يتفحص بنفس قواعد التعارض قبل الإضافة. المواعيد الصالحة تدخل كمسودة.</p></section>
    {message && <p className="review-message">{message}</p>}
    <section className="review-list" style={{ padding: 22 }}>
      <p style={{ fontSize: 12, margin: "0 0 12px" }}>الأعمدة: <bdi dir="ltr">title, course, instructor, departmentId, groupId, roomId, day, start, end, type, week</bdi>. اليوم رقم (0 الأحد إلى 6 السبت) أو اسمه.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <label className="review-return" style={{ display: "inline-flex", gap: 6, alignItems: "center", padding: "9px 12px", borderRadius: 8, cursor: "pointer", fontSize: 12 }}><FileUp size={15} /> اختر ملف CSV<input type="file" accept=".csv,text/csv" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} /></label>
        <a className="review-return" style={{ padding: "9px 12px", borderRadius: 8, fontSize: 12, textDecoration: "none" }} href={`data:text/csv;charset=utf-8,${encodeURIComponent(CSV_TEMPLATE)}`} download="maw3ed-import-template.csv">تحميل نموذج</a>
      </div>
      <textarea value={csv} onChange={(e) => setCsv(e.target.value)} dir="ltr" rows={6} placeholder="أو الصق محتوى CSV هنا" style={{ width: "100%", font: "12px monospace", padding: 10, border: "1px solid #e2e8e1", borderRadius: 8 }} />
      {!!parsed.length && <>
        <p style={{ fontSize: 12 }}><b>{valid.length}</b> صف صالح، <b>{parsed.length - valid.length}</b> فيه خطأ.</p>
        {parsed.filter((p) => p.errors.length).slice(0, 30).map((p) => <div key={p.line} className="review-message" style={{ background: "#fdf0ec", color: "#9a4a33", marginBottom: 6 }}>سطر {p.line}: {p.errors.join("، ")}</div>)}
        {parsed.filter((p) => p.warnings.length).slice(0, 30).map((p) => <div key={`w${p.line}`} className="review-message" style={{ background: "#fdf8ef", color: "#8a6a3a", marginBottom: 6 }}>تنبيه - سطر {p.line}: {p.warnings.join("، ")}</div>)}
        <button className="review-publish" disabled={!valid.length || busy} onClick={doImport}>{busy ? "جارٍ الاستيراد…" : `استيراد ${valid.length} موعد كمسودة`}</button>
      </>}
    </section>
  </main>;
}
