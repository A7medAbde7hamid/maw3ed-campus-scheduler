"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, LogOut, RotateCcw, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { demoData } from "@/lib/demo-data";
import type { ScheduleData } from "@/lib/types";
import "./review.css";

const days = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export default function ApprovalsPage() {
  const router = useRouter(); const { data: session, isPending } = authClient.useSession();
  const [data, setData] = useState<ScheduleData>(demoData); const [message, setMessage] = useState("");
  const user = session?.user as { name:string; campusRole?: string; departmentId?: string } | undefined;
  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (user?.campusRole !== "department_head") router.replace(user?.campusRole === "system_admin" ? "/admin/review" : "/"); }, [isPending, router, session, user?.campusRole]);
  async function load() { const response = await fetch("/api/schedule"); if (response.ok) { const remote = await response.json(); setData({ ...remote, groups: remote.groups ?? demoData.groups }); } }
  useEffect(() => { if (session) void load(); }, [session]);
  async function decide(action: "approve" | "return", id: string | string[]) {
    const ids = Array.isArray(id) ? id : [id];
    let note = "يرجى مراجعة الجدول وإعادة إرساله.";
    if (action === "return") { const typed = window.prompt("سبب الإعادة للتعديل", note); if (typed === null) return; note = typed.trim() || note; }
    const response = await fetch("/api/schedule", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, sessionIds: ids, note }) });
    const result = await response.json().catch(() => ({})); if (!response.ok) { setMessage(result.error ?? "تعذر تنفيذ القرار."); return; }
    setMessage(action === "approve" ? "تم اعتماد الموعد." : "أُعيد الموعد لمسؤول الجدول للتعديل."); await load();
  }
  const department = data.departments.find((item) => item.id === user?.departmentId);
  const pending = data.sessions.filter((item) => item.status === "submitted");
  if (isPending || !session || user?.campusRole !== "department_head") return <main className="auth-loading">جارٍ التحقق من صلاحية الاعتماد…</main>;
  return <main className="review-shell" dir="rtl"><header><a href="/" className="review-brand"><CalendarDaysIcon/><b>مَوعد</b></a><span>اعتماد جداول {department?.name}</span><button onClick={()=>authClient.signOut().then(()=>router.replace("/login"))}><LogOut size={16}/> خروج</button></header><section className="review-intro"><span>مراجعة رئيس القسم</span><h1>كل جدول يمر على صاحبه.</h1><p>راجع تفاصيل الوقت والمكان والمجموعة، ثم اعتمد الجدول أو أعده للمسؤول للتعديل.</p></section>{message&&<p className="review-message">{message}</p>}<section className="review-list"><div className="review-list-head"><h2>طلبات بانتظار اعتمادك</h2><span>{pending.length} موعد</span>{pending.length>1&&<button className="review-approve" onClick={()=>decide("approve",pending.map((p)=>p.id))}><Check size={15}/> اعتماد الكل</button>}</div>{pending.length?pending.map((item)=><article key={item.id}><div className="review-class"><strong>{item.title}</strong><span>{item.course} · {data.groups.find((group)=>group.id===item.groupId)?.label}</span><small>{days[item.day]} · {item.start}:00 – {item.end}:00 · {data.rooms.find((room)=>room.id===item.roomId)?.name}</small></div><div className="review-instructor">{item.instructor}<small>أرسله {item.submittedBy ?? "مسؤول الجدول"}</small></div><div className="review-actions"><button className="review-approve" onClick={()=>decide("approve",item.id)}><Check size={15}/> اعتماد</button><button className="review-return" onClick={()=>decide("return",item.id)}><RotateCcw size={15}/> إعادة للتعديل</button></div></article>):<div className="review-empty"><ShieldCheck size={26}/><b>لا توجد طلبات جديدة</b><span>ستظهر هنا الجداول التي يرسلها مسؤول القسم.</span></div>}</section><footer className="review-footer">صلاحية الاعتماد محصورة بحساب رئيس القسم المسجل في النظام.</footer></main>;
}

function CalendarDaysIcon(){return <span className="review-mark"><Check size={18}/></span>}
