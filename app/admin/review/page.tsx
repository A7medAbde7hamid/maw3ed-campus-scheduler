"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LogOut, Send } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useRemoteData } from "@/lib/use-remote-data";
import DataState from "@/components/data-state";
import type { ScheduleData } from "@/lib/types";
import "../../approvals/review.css";

const days=["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
function parseSchedule(raw: unknown): ScheduleData | null {
  const value = raw as Partial<ScheduleData> | null;
  if (!value || !Array.isArray(value.sessions) || !Array.isArray(value.rooms) || !Array.isArray(value.departments) || !Array.isArray(value.groups)) return null;
  return { sessions: value.sessions, rooms: value.rooms, departments: value.departments, groups: value.groups, published: value.published === true, semester: value.semester ?? "", weekAnchor: value.weekAnchor };
}
export default function AdminReviewPage(){
 const router=useRouter();const{data:session,isPending}=authClient.useSession();const[message,setMessage]=useState("");
 const user=session?.user as({campusRole?:string}|undefined);
 const authorised=Boolean(session)&&user?.campusRole==="system_admin";
 const remote=useRemoteData<ScheduleData>(authorised?"/api/schedule":null,parseSchedule);
 const data=remote.data;
 useEffect(()=>{if(isPending)return;if(!session)router.replace("/login");else if(user?.campusRole!=="system_admin")router.replace("/");},[isPending,router,session,user?.campusRole]);
 async function publish(){if(!data){setMessage("لم يكتمل تحميل الجداول بعد.");return;}const ids=data.sessions.filter((s)=>s.status==="approved").map((s)=>s.id);if(!ids.length){setMessage("لا توجد جداول معتمدة جاهزة للنشر.");return;}const r=await fetch("/api/schedule",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({action:"publish",sessionIds:ids})});const result=await r.json().catch(()=>({}));if(!r.ok){setMessage(result.error??"تعذر النشر.");return;}setMessage("نُشرت الجداول المعتمدة وأصبحت ظاهرة للطلاب.");await remote.reload();}
 if(isPending||!session||user?.campusRole!=="system_admin")return <main className="auth-loading">جارٍ التحقق من صلاحية النشر…</main>;
 if(remote.status==="loading"||remote.status==="idle"||!data)return <main className="auth-loading"><DataState tone={remote.status==="error"?"error":"loading"} message={remote.status==="error"?"تعذر تحميل الجداول المعتمدة. تأكد من اتصالك ثم حاول مرة أخرى.":"جارٍ تحميل الجداول المعتمدة…"} onRetry={remote.status==="error"?remote.reload:undefined}/></main>;
 const approved=data.sessions.filter((s)=>s.status==="approved");
 return <main className="review-shell" dir="rtl"><header><a href="/admin/accounts" className="review-brand"><span className="review-mark"><Check size={18}/></span><b>مَوعد</b></a><span>النشر النهائي · مسؤول النظام</span><button onClick={()=>authClient.signOut().then(()=>router.replace("/login"))}><LogOut size={16}/> خروج</button></header><section className="review-intro"><span>بعد اعتماد رؤساء الأقسام</span><h1>مراجعة أخيرة قبل وصولها للطلاب.</h1><p>تظهر للطلاب الجداول التي تم اعتمادها ونشرها من هذه الصفحة فقط.</p></section>{message&&<p className="review-message">{message}</p>}<section className="review-list"><div className="review-list-head"><h2>جداول معتمدة للنشر</h2><span>{approved.length} موعد</span></div>{approved.map((s)=><article key={s.id}><div className="review-class"><strong>{s.title}</strong><span>{data.departments.find((d)=>d.id===s.departmentId)?.name} · {data.groups.find((g)=>g.id===s.groupId)?.label}</span><small>{days[s.day]} · {s.start}:00–{s.end}:00 · {data.rooms.find((r)=>r.id===s.roomId)?.name}</small></div><div className="review-instructor">{s.approvedBy??"اعتماد رئيس القسم"}</div></article>)}{!approved.length&&<div className="review-empty"><Check size={24}/><b>لا توجد جداول معتمدة حتى الآن</b><span>ستظهر هنا بعد موافقة رئيس القسم.</span></div>}</section><button className="review-publish" disabled={!approved.length} onClick={publish}><Send size={16}/> نشر {approved.length} موعد للطلاب</button></main>;
}
