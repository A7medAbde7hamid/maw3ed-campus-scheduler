"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, Trash2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { CALENDAR_KINDS, dayConflicts, kindLabel, upcoming, type CalendarDay } from "@/lib/academic-calendar";
import type { ScheduleData } from "@/lib/types";
import "../../approvals/review.css";

export default function CalendarAdminPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user as ({ campusRole?: string } | undefined);
  const allowed = user?.campusRole === "system_admin" || user?.campusRole === "schedule_coordinator";
  const [days, setDays] = useState<(CalendarDay & { id: string })[]>([]);
  const [schedule, setSchedule] = useState<ScheduleData | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [draft, setDraft] = useState({ day: "", kind: "holiday", label: "" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setStatus("loading");
    const [calendar, timetable] = await Promise.all([
      fetch("/api/calendar", { cache: "no-store" }).catch(() => null),
      fetch("/api/schedule", { cache: "no-store" }).catch(() => null),
    ]);
    if (!calendar || !calendar.ok) { setStatus("error"); return; }
    setDays(await calendar.json().catch(() => []));
    if (timetable?.ok) setSchedule(await timetable.json().catch(() => null));
    setStatus("ready");
  }, []);

  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (!allowed) router.replace("/"); else load(); }, [isPending, router, session, allowed, load]);

  async function send(body: Record<string, unknown>, done: string) {
    setBusy(true);
    const response = await fetch("/api/calendar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) { setMessage(result.error ?? "تعذر تنفيذ الطلب."); return false; }
    setMessage(done);
    await load();
    return true;
  }

  const impact = useMemo(() => (schedule ? dayConflicts(schedule.sessions, days, schedule.weekAnchor ?? "2026-11-28") : []), [schedule, days]);
  const ahead = useMemo(() => upcoming(days, new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" })), [days]);

  if (isPending || !session || !allowed) return <main className="auth-loading">جارٍ التحقق من الصلاحية…</main>;

  return <main className="review-shell" dir="rtl">
    <header><a href="/" className="review-brand"><span className="review-mark"><Check size={18}/></span><b>مَوعد</b></a><span>التقويم الأكاديمي</span><a href="/admin/reports" className="button button-secondary">التقارير ←</a></header>
    <section className="review-intro"><span>أيام لا تُدرَّس</span><h1>التقويم الأكاديمي.</h1><p>سجّل العطلات وإغلاق الكلية وفترات الامتحانات كتواريخ. الجدول لا يتغير تلقائيًا: الصفحة تعرض لك المواعيد التي تقع في تلك الأيام لتقرر ما ينقل منها.</p></section>
    <section className="review-list">
      <div className="review-list-head"><h2>إضافة يوم</h2><span>{ahead.length} يومًا قادمًا</span></div>
      <article><form onSubmit={async (event) => { event.preventDefault(); if (await send({ ...draft }, "حُفظ اليوم في التقويم.")) setDraft({ day: "", kind: draft.kind, label: "" }); }} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", padding: "4px 0" }}>
        <label style={{ flex: "0 0 150px" }}>التاريخ<input type="date" required value={draft.day} onChange={(event) => setDraft({ ...draft, day: event.target.value })}/></label>
        <label style={{ flex: "0 0 150px" }}>النوع<select value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value })}>{CALENDAR_KINDS.map((item) => <option key={item.kind} value={item.kind}>{item.label}</option>)}</select></label>
        <label style={{ flex: 1, minWidth: 180 }}>الاسم<input required maxLength={80} value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} placeholder="عيد الفطر"/></label>
        <button className="button button-primary" type="submit" disabled={busy}>{busy ? "جارٍ…" : "إضافة"}</button>
      </form></article>
    </section>
    {status === "error" && <p className="review-message">تعذر تحميل التقويم. أعد المحاولة.</p>}
    <section className="review-list">
      <div className="review-list-head"><h2>الأيام المسجلة</h2><span>{days.length}</span></div>
      {ahead.map((day) => <article key={day.id ?? day.day}>
        <div className="review-class"><strong>{day.label}</strong><span>{day.day} · {kindLabel(day.kind)}</span></div>
        <div className="review-actions"><button className="button button-secondary" disabled={busy} onClick={() => { if (window.confirm(`حذف «${day.label}» من التقويم؟`)) send({ action: "delete", id: day.id }, "حُذف اليوم."); }}><Trash2 size={15}/> حذف</button></div>
      </article>)}
      {status === "ready" && !days.length && <div className="review-empty"><CalendarDays size={24}/><b>لا توجد أيام مسجلة</b></div>}
    </section>
    {!!impact.length && <section className="review-list">
      <div className="review-list-head"><h2>مواعيد تقع في هذه الأيام</h2><span>{impact.reduce((total, entry) => total + entry.sessions.length, 0)} موعدًا</span></div>
      {impact.map((entry) => <article key={entry.day.day}><div className="review-class"><strong>{entry.day.label} · {entry.day.day}</strong><span>{entry.sessions.length} موعدًا: {entry.sessions.slice(0, 4).map((item) => item.title).join("، ")}{entry.sessions.length > 4 ? "…" : ""}</span></div><div className="review-instructor">{kindLabel(entry.day.kind)}</div></article>)}
    </section>}
    {message && <p className="review-message" role="status">{message}</p>}
  </main>;
}
