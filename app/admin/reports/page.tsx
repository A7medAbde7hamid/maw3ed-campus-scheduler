"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, Check } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useRemoteData } from "@/lib/use-remote-data";
import DataState from "@/components/data-state";
import { approvalFunnel, lecturerLoad, roomUtilisation, totals } from "@/lib/reports";
import { resolveWindow } from "@/lib/schedule-rules";
import type { ScheduleData } from "@/lib/types";
import "../../approvals/review.css";

function parseSchedule(raw: unknown): ScheduleData | null {
  const value = raw as Partial<ScheduleData> | null;
  if (!value || !Array.isArray(value.sessions) || !Array.isArray(value.rooms) || !Array.isArray(value.departments) || !Array.isArray(value.groups)) return null;
  return { sessions: value.sessions, rooms: value.rooms, departments: value.departments, groups: value.groups, semester: value.semester ?? "", weekAnchor: value.weekAnchor, window: value.window };
}

export default function ReportsPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user as ({ campusRole?: string } | undefined);
  const allowed = user?.campusRole === "system_admin" || user?.campusRole === "schedule_coordinator" || user?.campusRole === "department_head";
  const remote = useRemoteData<ScheduleData>(allowed ? "/api/schedule" : null, parseSchedule);

  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (!allowed) router.replace("/"); }, [isPending, router, session, allowed]);

  if (isPending || !session) return <main className="auth-loading">جارٍ التحقق…</main>;
  const data = remote.data;
  const window = resolveWindow(data ?? undefined);
  const summary = data ? totals(data.sessions, data.rooms, window) : null;
  const rooms = data ? roomUtilisation(data.sessions, data.rooms, window) : [];
  const lecturers = data ? lecturerLoad(data.sessions) : [];
  const funnel = data ? approvalFunnel(data.sessions) : [];
  const busiest = rooms.slice(0, 10);
  const quietest = [...rooms].filter((room) => room.id !== "Online").slice(-5).reverse();

  return <main className="review-shell" dir="rtl">
    <header><a href="/" className="review-brand"><span className="review-mark"><Check size={18}/></span><b>مَوعد</b></a><span>التقارير التشغيلية · {data?.semester ?? ""}</span><a href="/admin/history" className="button button-secondary">سجل التعديلات ←</a></header>
    <section className="review-intro"><span>أرقام من الجدول الحالي</span><h1>أين تُستخدم القاعات والوقت.</h1><p>هذه الأرقام محسوبة من المواعيد المحفوظة الآن، وليست تقديرات. تُحدَّث عند كل تحميل للصفحة.</p></section>
    {remote.status === "error" && <DataState tone="error" message="تعذر تحميل الجدول، ولا يمكن حساب التقارير." onRetry={remote.reload}/>}
    {remote.status === "loading" && <DataState tone="loading" message="جارٍ حساب التقارير…"/>}
    {summary && <section className="review-list">
      <div className="review-list-head"><h2>الإجمالي</h2><span>{summary.sessions} موعدًا</span></div>
      <article><div className="review-class"><strong>ساعات مجدولة</strong><span>{summary.hours} ساعة</span></div><div className="review-instructor">على {summary.rooms} مكانًا</div></article>
      <article><div className="review-class"><strong>نسبة إشغال القاعات</strong><span>{summary.utilisation}%</span></div><div className="review-instructor">من ساعات اليوم الدراسي {window.start}:00–{window.end}:00</div></article>
    </section>}
    {!!funnel.length && <section className="review-list">
      <div className="review-list-head"><h2>مسار الاعتماد</h2><span>{funnel.reduce((total, stage) => total + stage.count, 0)} موعدًا</span></div>
      {funnel.map((stage) => <article key={stage.stage}><div className="review-class"><strong>{stage.label}</strong><span>{stage.count}</span></div><div className="review-instructor">{summary?.sessions ? Math.round((stage.count / summary.sessions) * 100) : 0}% من الجدول</div></article>)}
    </section>}
    {!!busiest.length && <section className="review-list">
      <div className="review-list-head"><h2>أكثر القاعات إشغالًا</h2><span>أعلى 10</span></div>
      {busiest.map((room) => <article key={room.id}><div className="review-class"><strong>{room.name}</strong><span>{room.hours} ساعة</span></div><div className="review-instructor">{room.share}% من ساعات اليوم</div></article>)}
    </section>}
    {!!quietest.length && <section className="review-list">
      <div className="review-list-head"><h2>قاعات شبه فارغة</h2><span>أقل 5</span></div>
      {quietest.map((room) => <article key={room.id}><div className="review-class"><strong>{room.name}</strong><span>{room.hours} ساعة</span></div><div className="review-instructor">{room.share}% من ساعات اليوم</div></article>)}
    </section>}
    {!!lecturers.length && <section className="review-list">
      <div className="review-list-head"><h2>أحمال المحاضرين</h2><span>{lecturers.length} محاضرًا</span></div>
      {lecturers.slice(0, 12).map((item) => <article key={item.instructor}><div className="review-class"><strong>{item.instructor}</strong><span>{item.hours} ساعة</span></div><div className="review-instructor">{item.sessions} موعدًا</div></article>)}
    </section>}
    <footer className="review-footer"><BarChart3 size={15}/> الأرقام تشمل كل المواعيد المسجلة بغض النظر عن حالتها، حتى يظهر ما لم يُنشر بعد.</footer>
  </main>;
}
