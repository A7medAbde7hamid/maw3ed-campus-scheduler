"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, FileUp, LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { findConflicts } from "@/lib/conflicts";
import { checkSessionTime, describeTimeIssue } from "@/lib/schedule-rules";
import type { ScheduleData, Session } from "@/lib/types";
import "../../approvals/review.css";

const dayNames: Record<string, number> = { "الأحد": 0, "الاحد": 0, "الإثنين": 1, "الاثنين": 1, "الثلاثاء": 2, "الأربعاء": 3, "الاربعاء": 3, "الخميس": 4, "الجمعة": 5, "السبت": 6, sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const TEMPLATE = "title,course,instructor,departmentId,groupId,roomId,day,start,end,type,week\nDatabases,CS 204,Dr. Example,ai,ai-y2-g1,A01,sat,9,11,محاضرة,\n";

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

type Parsed = { line: number; session?: Session; errors: string[] };

export default function ImportPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user as ({ campusRole?: string } | undefined);
  const [data, setData] = useState<ScheduleData | null>(null);
  const [csv, setCsv] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (user?.campusRole !== "system_admin") router.replace("/"); }, [isPending, router, session, user?.campusRole]);
  useEffect(() => { if (!session || user?.campusRole !== "system_admin") return; fetch("/api/schedule").then((r) => r.json()).then((d) => setData(d as ScheduleData)).catch(() => setMessage("تعذر تحميل الجدول الحالي.")); }, [session, user?.campusRole]);

  const parsed = useMemo<Parsed[]>(() => {
    if (!data || !csv.trim()) return [];
    const rows = parseCsv(csv); const head = rows[0].map((h) => h.trim()); const idx = (k: string) => head.indexOf(k);
    const out: Parsed[] = []; const accepted: Session[] = [];
    rows.slice(1).forEach((r, n) => {
      const get = (k: string) => (r[idx(k)] ?? "").trim(); const errors: string[] = [];
      const dayRaw = get("day").toLowerCase(); const day = /^\d$/.test(dayRaw) ? Number(dayRaw) : dayNames[dayRaw] ?? dayNames[dayRaw.slice(0, 3)];
      const start = Number(get("start")); const end = Number(get("end")); const week = get("week") ? Number(get("week")) : undefined;
      const type = (get("type") || "محاضرة") as Session["type"];
      if (!get("title")) errors.push("اسم المقرر ناقص");
      if (!data.departments.some((d) => d.id === get("departmentId"))) errors.push("القسم غير معروف");
      if (!data.groups.some((g) => g.id === get("groupId") && g.departmentId === get("departmentId"))) errors.push("المجموعة غير معروفة لهذا القسم");
      if (!data.rooms.some((x) => x.id === get("roomId"))) errors.push("القاعة غير معروفة");
      if (day === undefined || day < 0 || day > 6) errors.push("اليوم غير صالح");
      const timeIssue = checkSessionTime(start, end);
      if (timeIssue) errors.push(describeTimeIssue(timeIssue));
      if (week !== undefined && week !== 1 && week !== 2) errors.push("الأسبوع 1 أو 2 أو فارغ");
      if (!["محاضرة", "سكشن", "معمل"].includes(type)) errors.push("النوع: محاضرة أو سكشن أو معمل");
      let s: Session | undefined;
      if (!errors.length) {
        s = { id: `imp${Date.now().toString(36)}${n}`, title: get("title"), course: get("course") || get("title"), instructor: get("instructor") || "غير محدد", departmentId: get("departmentId"), groupId: get("groupId"), roomId: get("roomId"), day, start, end, type, week: week as 1 | 2 | undefined, status: "draft" };
        const issues = findConflicts(s, [...data.sessions, ...accepted], data.rooms);
        if (issues.length) { errors.push(issues[0].message); s = undefined; } else accepted.push(s);
      }
      out.push({ line: n + 2, session: s, errors });
    });
    return out;
  }, [csv, data]);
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
        <a className="review-return" style={{ padding: "9px 12px", borderRadius: 8, fontSize: 12, textDecoration: "none" }} href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`} download="maw3ed-import-template.csv">تحميل نموذج</a>
      </div>
      <textarea value={csv} onChange={(e) => setCsv(e.target.value)} dir="ltr" rows={6} placeholder="أو الصق محتوى CSV هنا" style={{ width: "100%", font: "12px monospace", padding: 10, border: "1px solid #e2e8e1", borderRadius: 8 }} />
      {!!parsed.length && <>
        <p style={{ fontSize: 12 }}><b>{valid.length}</b> صف صالح، <b>{parsed.length - valid.length}</b> فيه خطأ.</p>
        {parsed.filter((p) => p.errors.length).slice(0, 30).map((p) => <div key={p.line} className="review-message" style={{ background: "#fdf0ec", color: "#9a4a33", marginBottom: 6 }}>سطر {p.line}: {p.errors.join("، ")}</div>)}
        <button className="review-publish" disabled={!valid.length || busy} onClick={doImport}>{busy ? "جارٍ الاستيراد…" : `استيراد ${valid.length} موعد كمسودة`}</button>
      </>}
    </section>
  </main>;
}
