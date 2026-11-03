"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, MapPin, Search, LogOut, BookOpen } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { demoData } from "@/lib/demo-data";
import type { ScheduleData } from "@/lib/types";
import "./student.css";

const weekdays = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس"];
export default function StudentPage() {
  const router = useRouter(); const { data: session, isPending } = authClient.useSession();
  const [data, setData] = useState<ScheduleData>(demoData); const [search, setSearch] = useState(""); const [day, setDay] = useState("all");
  const user = session?.user as { name:string; campusRole?: string; groupId?: string; departmentId?: string } | undefined;
  useEffect(() => { if (!isPending && !session) router.replace("/login"); else if (user && user.campusRole !== "student") router.replace("/"); }, [isPending, router, session, user?.campusRole]);
  useEffect(() => { if (!session) return; fetch("/api/schedule").then(async (r) => { if (!r.ok) return; const remote = await r.json(); setData({ ...remote, groups: remote.groups ?? demoData.groups }); }).catch(() => undefined); }, [session]);
  const visible = useMemo(() => data.sessions.filter((item) => (day === "all" || item.day === Number(day)) && `${item.title} ${item.course} ${item.roomId} ${data.rooms.find((room) => room.id === item.roomId)?.name}`.toLowerCase().includes(search.toLowerCase())), [data.rooms, data.sessions, day, search]);
  if (isPending || !session || user?.campusRole !== "student") return <main className="auth-loading">جارٍ فتح جدولك…</main>;
  const group = data.groups.find((item) => item.id === user.groupId);
  return <main className="student-shell" dir="rtl"><header className="student-header"><a className="student-brand" href="/student"><span><CalendarDays size={20}/></span><strong>مَوعد</strong></a><div className="student-campus"><b>كلية حلوان التكنولوجية الدولية</b><span>بوابة الطالب</span></div><button className="student-logout" onClick={()=>authClient.signOut().then(()=>router.replace("/login"))}><LogOut size={16}/> خروج</button></header><section className="student-hero"><div><span className="student-eyebrow">جدولك الدراسي · {data.semester}</span><h1>يوم دراسي مرتب.</h1><p>{data.departments.find((item)=>item.id===user.departmentId)?.name ?? "القسم"} {group?`· ${group.label}`:""}</p></div><div className="student-hero-mark"><BookOpen size={28}/></div></section><section className="student-controls"><label className="student-search"><Search size={18}/><input value={search} onChange={(event)=>setSearch(event.target.value)} placeholder="ابحث باسم المادة أو كودها أو القاعة"/></label><label className="student-day"><span>اليوم</span><select value={day} onChange={(event)=>setDay(event.target.value)}><option value="all">كل الأسبوع</option>{weekdays.map((label,index)=><option key={label} value={index}>{label}</option>)}</select></label></section><section className="student-schedule"><div className="student-schedule-top"><h2>المواعيد المنشورة</h2><span>{visible.length} موعد</span></div>{visible.length?visible.map((item)=><article className="student-class" key={item.id}><div className="student-time"><b>{weekdays[item.day]}</b><span>{String(item.start).padStart(2,"0")}:00 – {String(item.end).padStart(2,"0")}:00</span></div><div className="student-course"><strong>{item.title}</strong><span>{item.course} · {item.type}</span></div><div className="student-room"><MapPin size={16}/><span><b>{data.rooms.find((room)=>room.id===item.roomId)?.name ?? item.roomId}</b><small>مبنى {data.rooms.find((room)=>room.id===item.roomId)?.building}</small></span></div><div className="student-instructor">{item.instructor}</div></article>):<div className="student-empty">لا توجد مواعيد منشورة تطابق بحثك.</div>}</section><footer className="student-footer">الجدول يعرض المواعيد التي اعتمدتها الكلية ونشرتها رسميًا.</footer></main>;
}
