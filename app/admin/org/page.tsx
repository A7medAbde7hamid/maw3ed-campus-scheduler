"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { GraduationCap, Plus, Users } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useRemoteData } from "@/lib/use-remote-data";
import DataState from "@/components/data-state";
import type { ScheduleData } from "@/lib/types";
import "../../login/login.css";

function parseSchedule(raw: unknown): ScheduleData | null {
  const value = raw as Partial<ScheduleData> | null;
  if (!value || !Array.isArray(value.sessions) || !Array.isArray(value.rooms) || !Array.isArray(value.departments) || !Array.isArray(value.groups)) return null;
  return { sessions: value.sessions, rooms: value.rooms, departments: value.departments, groups: value.groups, semester: value.semester ?? "", weekAnchor: value.weekAnchor };
}

const emptyDept = { id: "", name: "", short: "", color: "#2f6b60" };
const emptyGroup = { id: "", departmentId: "", year: "1", section: "1", bigGroup: "", label: "" };

export default function OrgPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user as ({ campusRole?: string } | undefined);
  const allowed = user?.campusRole === "system_admin" || user?.campusRole === "schedule_coordinator";
  const remote = useRemoteData<ScheduleData>(allowed ? "/api/schedule" : null, parseSchedule);
  const [dept, setDept] = useState(emptyDept);
  const [group, setGroup] = useState(emptyGroup);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (!allowed) router.replace("/"); }, [isPending, router, session, allowed]);

  const departments = remote.data?.departments ?? [];
  const groups = useMemo(() => [...(remote.data?.groups ?? [])].sort((a, b) => a.departmentId.localeCompare(b.departmentId) || a.year - b.year || a.section - b.section), [remote.data]);
  const isAdmin = user?.campusRole === "system_admin";

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    const response = await fetch("/api/org", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) { setMessage(result.error ?? "تعذر الحفظ."); return false; }
    setMessage("تم الحفظ.");
    remote.reload();
    return true;
  }

  async function saveDepartment(event: React.FormEvent) {
    event.preventDefault();
    if (!isAdmin) { setMessage("تعديل الأقسام لمسؤول النظام فقط."); return; }
    if (await send({ kind: "department", ...dept })) setDept(emptyDept);
  }

  async function saveGroup(event: React.FormEvent) {
    event.preventDefault();
    if (await send({ kind: "group", ...group, bigGroup: group.bigGroup || undefined })) setGroup({ ...emptyGroup, departmentId: group.departmentId });
  }

  if (isPending || !session) return <main className="auth-loading">جارٍ التحقق…</main>;

  return <main className="login-page" dir="rtl"><section className="login-story">
    <div className="login-brand"><span className="login-brand-mark"><GraduationCap size={20}/></span><strong>مَوعد</strong><span>MAW3ED</span></div>
    <div className="story-copy"><span className="story-kicker"><i/> هيكل الكلية</span><h1>الأقسام<br/><em>والمجموعات.</em></h1><p>هذه هي البنية التي تُبنى عليها الجداول: كل قسم له اختصار ولون، وكل مجموعة دراسية تنتمي لقسم وفرقة وسكشن.</p></div>
    <div className="story-foot"><a href="/admin/rooms" style={{color:"inherit"}}>إدارة القاعات ←</a> · <a href="/admin/catalog" style={{color:"inherit"}}>المحاضرون والمقررات ←</a></div>
  </section><section className="login-side"><div className="login-card" style={{width:"min(100%,620px)"}}>
    <div className="login-card-heading"><div className="login-symbol"><Users size={19}/></div><span>الهيكل الأكاديمي</span></div>
    <h2>{dept.id ? "تعديل قسم" : "إضافة قسم"}</h2>
    {remote.status === "error" && <DataState tone="error" message="تعذر تحميل البنية الحالية، والحفظ متوقف حتى يكتمل التحميل." onRetry={remote.reload}/>}
    {remote.status === "loading" && <DataState tone="loading" message="جارٍ تحميل الأقسام والمجموعات…"/>}
    {isAdmin && <form className="login-form" onSubmit={saveDepartment}>
      <label>اسم القسم</label><input required value={dept.name} onChange={(event) => setDept({ ...dept, name: event.target.value })} placeholder="مثال: علوم البيانات"/>
      <div style={{display:"flex",gap:8}}>
        <div style={{flex:1}}><label>الاختصار</label><input required value={dept.short} onChange={(event) => setDept({ ...dept, short: event.target.value })} placeholder="DS"/></div>
        <div style={{flex:1}}><label>اللون</label><input type="color" value={dept.color} onChange={(event) => setDept({ ...dept, color: event.target.value })}/></div>
      </div>
      <button className="login-submit" type="submit" disabled={busy || remote.status !== "ready"}><Plus size={16}/> {dept.id ? "حفظ تعديل القسم" : "إضافة القسم"}</button>
    </form>}
    {isAdmin && <div style={{marginTop:14}}>
      <strong style={{fontSize:12}}>الأقسام المسجلة</strong>
      {departments.map((item) => <p key={item.id} style={{fontSize:11,color:"#515766",display:"flex",gap:8,alignItems:"center",margin:"4px 0"}}>
        <span style={{width:10,height:10,borderRadius:3,background:item.color,display:"inline-block"}}/>
        <b style={{fontWeight:600}}>{item.name}</b><span style={{color:"#8a909b"}}>{item.short}</span>
        <button type="button" onClick={() => setDept({ id: item.id, name: item.name, short: item.short, color: item.color })} style={{marginInlineStart:"auto",fontSize:10,background:"none",border:0,color:"#2f6b60",cursor:"pointer"}}>تعديل</button>
      </p>)}
      {!departments.length && <p style={{fontSize:11,color:"#8a909b"}}>لا توجد أقسام بعد.</p>}
    </div>}
    <div style={{marginTop:18,borderTop:"1px solid #edf0ed",paddingTop:12}}>
      <h2 style={{fontSize:15}}>{group.id ? "تعديل مجموعة" : "إضافة مجموعة دراسية"}</h2>
      <form className="login-form" onSubmit={saveGroup}>
        <label>القسم</label><select required value={group.departmentId} onChange={(event) => setGroup({ ...group, departmentId: event.target.value })}><option value="">اختر القسم</option>{departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        <div style={{display:"flex",gap:8}}>
          <div style={{flex:1}}><label>الفرقة</label><select value={group.year} onChange={(event) => setGroup({ ...group, year: event.target.value })}>{[1,2,3,4].map((year) => <option key={year} value={year}>الفرقة {year}</option>)}</select></div>
          <div style={{flex:1}}><label>السكشن</label><input type="number" min="1" max="99" value={group.section} onChange={(event) => setGroup({ ...group, section: event.target.value })}/></div>
          <div style={{flex:1}}><label>المجموعة الكبيرة</label><input type="number" min="1" max="99" value={group.bigGroup} onChange={(event) => setGroup({ ...group, bigGroup: event.target.value })} placeholder="اختياري"/></div>
        </div>
        <label>الاسم المعروض (اختياري)</label><input value={group.label} onChange={(event) => setGroup({ ...group, label: event.target.value })} placeholder="الفرقة 2 · المجموعة الكبيرة 1 · سكشن 3"/>
        <button className="login-submit" type="submit" disabled={busy || remote.status !== "ready"}><Plus size={16}/> {group.id ? "حفظ تعديل المجموعة" : "إضافة المجموعة"}</button>
      </form>
      <div style={{marginTop:10}}>
        <strong style={{fontSize:12}}>المجموعات المسجلة · {groups.length}</strong>
        <div style={{maxHeight:220,overflow:"auto",marginTop:6}}>
          {groups.map((item) => <p key={item.id} style={{fontSize:11,color:"#515766",display:"flex",gap:8,alignItems:"center",margin:"3px 0"}}>
            <span style={{color:"#8a909b"}}>{departments.find((department) => department.id === item.departmentId)?.short ?? item.departmentId}</span>
            <b style={{fontWeight:600}}>{item.label}</b>
            <button type="button" onClick={() => setGroup({ id: item.id, departmentId: item.departmentId, year: String(item.year), section: String(item.section), bigGroup: item.bigGroup ? String(item.bigGroup) : "", label: item.label })} style={{marginInlineStart:"auto",fontSize:10,background:"none",border:0,color:"#2f6b60",cursor:"pointer"}}>تعديل</button>
          </p>)}
          {!groups.length && <p style={{fontSize:11,color:"#8a909b"}}>لا توجد مجموعات بعد.</p>}
        </div>
      </div>
    </div>
    {message && <p className="login-message" role="status">{message}</p>}
  </div></section></main>;
}
