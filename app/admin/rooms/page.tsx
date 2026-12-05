"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { DoorOpen, Plus, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useRemoteData } from "@/lib/use-remote-data";
import DataState from "@/components/data-state";
import type { Room, ScheduleData } from "@/lib/types";
import "../../login/login.css";

function parseSchedule(raw: unknown): ScheduleData | null {
  const value = raw as Partial<ScheduleData> | null;
  if (!value || !Array.isArray(value.sessions) || !Array.isArray(value.rooms) || !Array.isArray(value.departments) || !Array.isArray(value.groups)) return null;
  return { sessions: value.sessions, rooms: value.rooms, departments: value.departments, groups: value.groups, published: value.published === true, semester: value.semester ?? "", weekAnchor: value.weekAnchor };
}

export default function RoomsAdminPage(){const router=useRouter();const{data:session,isPending}=authClient.useSession();const[rooms,setRooms]=useState<Room[]>([]);const[message,setMessage]=useState("");const[draft,setDraft]=useState({id:"",name:"",building:"A",capacity:""});const user=session?.user as({campusRole?:string}|undefined);
 const authorised=Boolean(session)&&user?.campusRole==="system_admin";
 const remote=useRemoteData<ScheduleData>(authorised?"/api/schedule":null,parseSchedule);
 useEffect(()=>{if(isPending)return;if(!session)router.replace("/login");else if(user?.campusRole!=="system_admin")router.replace("/");},[isPending,router,session,user?.campusRole]);
 useEffect(()=>{if(remote.data)setRooms(remote.data.rooms);},[remote.data]);
 async function add(event:React.FormEvent){event.preventDefault();if(remote.status!=="ready"){setMessage("انتظر تحميل قائمة الأماكن قبل الإضافة.");return;}const response=await fetch("/api/rooms",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...draft,capacity:draft.capacity?Number(draft.capacity):undefined})});const result=await response.json().catch(()=>({}));if(!response.ok){setMessage(result.error??"تعذر إضافة القاعة.");return;}setRooms((current)=>[...current,result.room]);setDraft({id:"",name:"",building:"A",capacity:""});setMessage("تمت إضافة المكان إلى القائمة المشتركة.");}
 if(isPending||!session)return <main className="auth-loading">جارٍ التحقق…</main>;
 const loading=remote.status==="loading"||remote.status==="idle";
 return <main className="login-page" dir="rtl"><section className="login-story"><div className="login-brand"><span className="login-brand-mark"><DoorOpen size={20}/></span><strong>مَوعد</strong><span>MAW3ED</span></div><div className="story-copy"><span className="story-kicker"><i/> إدارة موارد الكلية</span><h1>كل مساحة<br/><em>لها مكانها.</em></h1><p>أضف القاعات والسكاشن التي لم تُدرج بعد، وستظهر فورًا لكل منسقي الجداول.</p></div><div className="story-foot"><a href="/admin/accounts" style={{color:"inherit"}}>العودة لحسابات المستخدمين ←</a></div></section><section className="login-side"><div className="login-card" style={{width:"min(100%,520px)"}}><div className="login-card-heading"><div className="login-symbol"><ShieldCheck size={19}/></div><span>الأماكن المشتركة</span></div><h2>إضافة قاعة أو سكشن</h2><p className="login-lede">اكتب الاسم المعروف رسميًا، ثم حدّد المبنى. يمكن ترك السعة فارغة حتى التأكد منها.</p>{loading&&<DataState tone="loading" message="جارٍ تحميل الأماكن المسجلة…"/>}{remote.status==="error"&&<DataState tone="error" message="تعذر تحميل الأماكن المسجلة، والإضافة متوقفة حتى يكتمل التحميل." onRetry={remote.reload}/>}<form className="login-form" onSubmit={add}><label>رقم القاعة</label><input required value={draft.id} onChange={(e)=>setDraft({...draft,id:e.target.value})} placeholder="مثال: F102"/><label>الاسم المعروض</label><input required value={draft.name} onChange={(e)=>setDraft({...draft,name:e.target.value})} placeholder="قاعة أو معمل أو سكشن"/><label>المبنى</label><select value={draft.building} onChange={(e)=>setDraft({...draft,building:e.target.value})}>{["A","G","D","F","C","Online"].map((building)=><option key={building} value={building}>{building==="Online"?"أونلاين":`مبنى ${building}`}</option>)}</select><label>السعة (اختياري)</label><input type="number" min="1" max="2000" value={draft.capacity} onChange={(e)=>setDraft({...draft,capacity:e.target.value})}/>{message&&<p className="login-message" role="status">{message}</p>}<button className="login-submit" type="submit" disabled={remote.status!=="ready"}><Plus size={16}/> إضافة المكان</button></form><div style={{marginTop:18,borderTop:"1px solid #edf0ed",paddingTop:12}}><strong style={{fontSize:12}}>المباني المسجلة</strong>{["A","G","D","F","C","Online"].map((b)=>{const n=rooms.filter((r)=>r.building===b).length;return <p key={b} style={{fontSize:11,color:"#718078"}}>{b==="Online"?"أونلاين":`مبنى ${b}`} · {n} {n===1?"مكان":"أماكن"}</p>;})}</div></div></section></main>;
}
