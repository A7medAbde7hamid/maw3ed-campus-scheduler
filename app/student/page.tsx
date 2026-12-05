"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, MapPin, Search, LogOut, BookOpen } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { currentWeek } from "@/lib/week";
import { useRemoteData } from "@/lib/use-remote-data";
import DataState from "@/components/data-state";
import type { ScheduleData } from "@/lib/types";
import "./student.css";

const weekdays = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const dayOrder = [6, 0, 1, 2, 3, 4, 5];

function parseSchedule(raw: unknown): ScheduleData | null {
  const value = raw as Partial<ScheduleData> | null;
  if (!value || !Array.isArray(value.sessions) || !Array.isArray(value.rooms) || !Array.isArray(value.departments) || !Array.isArray(value.groups)) return null;
  return {
    sessions: value.sessions,
    rooms: value.rooms,
    departments: value.departments,
    groups: value.groups,
    published: value.published === true,
    semester: value.semester ?? "",
    weekAnchor: value.weekAnchor,
  };
}

export default function StudentPage() {
  const router = useRouter(); const { data: session, isPending } = authClient.useSession();
  const [search, setSearch] = useState(""); const [day, setDay] = useState("all"); const [week, setWeek] = useState<1 | 2>(1);
  const user = session?.user as { name:string; campusRole?: string; groupId?: string; departmentId?: string } | undefined;
  const authorised = Boolean(session) && user?.campusRole === "student";
  const remote = useRemoteData<ScheduleData>(authorised ? "/api/schedule" : null, parseSchedule);
  const data = remote.data;
  useEffect(() => { if (!isPending && !session) router.replace("/login"); else if (user && user.campusRole !== "student") router.replace("/"); }, [isPending, router, session, user?.campusRole]);
  useEffect(() => { if (data) setWeek(currentWeek(data.weekAnchor)); }, [data]);
  const visible = useMemo(() => (data ? data.sessions.filter((item) => (!item.week || item.week === week) && (day === "all" || item.day === Number(day)) && `${item.title} ${item.course} ${item.roomId} ${data.rooms.find((room) => room.id === item.roomId)?.name}`.toLowerCase().includes(search.toLowerCase())).sort((a, b) => dayOrder.indexOf(a.day) - dayOrder.indexOf(b.day) || a.start - b.start) : []), [data, day, search, week]);
  if (isPending || !session || user?.campusRole !== "student") return <main className="auth-loading">جارٍ فتح جدولك…</main>;
  if (remote.status === "loading" || remote.status === "idle") return <main className="auth-loading"><DataState tone="loading" message="جارٍ تحميل جدولك من الكلية…"/></main>;
  if (remote.status === "error" || !data) return <main className="auth-loading"><DataState tone="error" message="تعذر تحميل جدولك. تأكد من اتصالك ثم حاول مرة أخرى." onRetry={remote.reload}/></main>;
  const group = data.groups.find((item) => item.id === user.groupId);
  return <main className="student-shell" dir="rtl"><header className="student-header"><a className="student-brand" href="/student"><span><CalendarDays size={20}/></span><strong>مَوعد</strong></a><div className="student-campus"><b>كلية حلوان التكنولوجية الدولية</b><span>بوابة الطالب</span></div><button className="student-logout" onClick={()=>authClient.signOut().then(()=>router.replace("/login"))}><LogOut size={16}/> خروج</button></header><section className="student-hero"><div><span className="student-eyebrow">جدولك الدراسي · {data.semester}</span><h1>يوم دراسي مرتب.</h1><p>{data.departments.find((item)=>item.id===user.departmentId)?.name ?? "القسم"} {group?`· ${group.label}`:""}</p></div><div className="student-hero-mark"><BookOpen size={28}/></div></section><section className="student-controls"><div className="student-week" role="group" aria-label="الأسبوع"><button type="button" className={week===1?"active":""} onClick={()=>setWeek(1)}>الأسبوع الأول</button><button type="button" className={week===2?"active":""} onClick={()=>setWeek(2)}>الأسبوع الثاني</button></div><label className="student-search"><Search size={18}/><input value={search} onChange={(event)=>setSearch(event.target.value)} placeholder="ابحث باسم المادة أو كودها أو القاعة"/></label><label className="student-day"><span>اليوم</span><select value={day} onChange={(event)=>setDay(event.target.value)}><option value="all">كل الأسبوع</option>{dayOrder.map((index)=><option key={index} value={index}>{weekdays[index]}</option>)}</select></label></section><section className="student-schedule"><div className="student-schedule-top"><h2>المواعيد المنشورة · {week===1?"الأسبوع الأول":"الأسبوع الثاني"}</h2><span>{visible.length} موعد</span></div>{visible.length?visible.map((item)=><article className="student-class" key={item.id}><div className="student-time"><b>{weekdays[item.day]}</b><span dir="ltr">{String(item.start).padStart(2,"0")}:00 – {String(item.end).padStart(2,"0")}:00</span></div><div className="student-course"><strong>{item.title}</strong><span>{item.course} · {item.type}{item.week?` · أسبوع ${item.week}`:""}</span></div><div className="student-room"><MapPin size={16}/><span><b>{data.rooms.find((room)=>room.id===item.roomId)?.name ?? item.roomId}</b><small>مبنى {data.rooms.find((room)=>room.id===item.roomId)?.building}</small></span></div><div className="student-instructor">{item.instructor}</div></article>):<div className="student-empty">{data.sessions.length ? "لا توجد مواعيد منشورة تطابق بحثك." : "لم تنشر الكلية جدولًا بعد. راجع صفحتك لاحقًا."}</div>}</section><footer className="student-footer">الجدول يعرض المواعيد التي اعتمدتها الكلية ونشرتها رسميًا.</footer></main>;
}
