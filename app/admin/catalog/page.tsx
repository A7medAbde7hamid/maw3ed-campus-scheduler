"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Plus, Users } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import type { Department } from "@/lib/types";
import "../../login/login.css";

type Lecturer = { id: string; name: string; departmentId: string | null; email: string | null; active: boolean };
type Course = { id: string; code: string; title: string; departmentId: string | null; credits: number | null };

export default function CatalogPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user as ({ campusRole?: string } | undefined);
  const allowed = user?.campusRole === "system_admin" || user?.campusRole === "schedule_coordinator";
  const [lecturers, setLecturers] = useState<Lecturer[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [lecturer, setLecturer] = useState({ id: "", name: "", departmentId: "", email: "" });
  const [course, setCourse] = useState({ id: "", code: "", title: "", departmentId: "", credits: "" });

  const load = useCallback(async () => {
    setStatus("loading");
    const [catalog, schedule] = await Promise.all([
      fetch("/api/catalog", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).catch(() => null),
      fetch("/api/schedule", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).catch(() => null),
    ]);
    if (!catalog) { setStatus("error"); return; }
    setLecturers(catalog.lecturers ?? []);
    setCourses(catalog.courses ?? []);
    setDepartments(schedule?.departments ?? []);
    setStatus("ready");
  }, []);

  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (!allowed) router.replace("/"); else load(); }, [isPending, router, session, allowed, load]);

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    const response = await fetch("/api/catalog", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) { setMessage(result.error ?? "تعذر الحفظ."); return false; }
    setMessage("تم الحفظ.");
    await load();
    return true;
  }

  if (isPending || !session) return <main className="auth-loading">جارٍ التحقق…</main>;

  return <main className="login-page" dir="rtl"><section className="login-story">
    <div className="login-brand"><span className="login-brand-mark"><BookOpen size={20}/></span><strong>مَوعد</strong><span>MAW3ED</span></div>
    <div className="story-copy"><span className="story-kicker"><i/> كتالوج الكلية</span><h1>المحاضرون<br/><em>والمقررات.</em></h1><p>سجل واحد لكل محاضر وكل مقرر، حتى تصبح الأسماء في الجدول مرجعًا لا نصًا حرًا يُكتب كل مرة.</p></div>
    <div className="story-foot"><a href="/admin/org" style={{color:"inherit"}}>الأقسام والمجموعات ←</a></div>
  </section><section className="login-side"><div className="login-card" style={{width:"min(100%,640px)"}}>
    <div className="login-card-heading"><div className="login-symbol"><Users size={19}/></div><span>المحاضرون والمقررات</span></div>
    {status === "error" && <p className="login-message" role="status">تعذر تحميل الكتالوج. أعد المحاولة.</p>}
    <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:10,flexWrap:"wrap"}}>
      <button className="button button-secondary" type="button" disabled={busy || status !== "ready"} onClick={async () => {
        const preview = await fetch("/api/catalog", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "import" }) }).then((response) => response.json()).catch(() => ({}));
        if (preview?.error) { setMessage(preview.error); return; }
        if (!window.confirm(`سيُضاف ${preview.lecturers ?? 0} محاضرًا و${preview.courses ?? 0} مقررًا من الجدول الحالي إلى الكتالوج. المتابعة؟`)) return;
        if (await send({ kind: "import", commit: true })) setMessage("تم استيراد المحاضرين والمقررات من الجدول.");
      }}><Plus size={15}/> استيراد من الجدول</button>
      <span style={{fontSize:11,color:"#8a909b"}}>يقرأ الأسماء والأكواد الموجودة في المواعيد ولا يعدّل الجدول.</span>
    </div>
    <h2>{lecturer.id ? "تعديل محاضر" : "إضافة محاضر"}</h2>
    <form className="login-form" onSubmit={async (event) => { event.preventDefault(); if (await send({ kind: "lecturer", ...lecturer })) setLecturer({ id: "", name: "", departmentId: lecturer.departmentId, email: "" }); }}>
      <label>اسم المحاضر</label><input required value={lecturer.name} onChange={(event) => setLecturer({ ...lecturer, name: event.target.value })} placeholder="د. منى عبد الرحمن"/>
      <div style={{display:"flex",gap:8}}>
        <div style={{flex:1}}><label>القسم</label><select value={lecturer.departmentId} onChange={(event) => setLecturer({ ...lecturer, departmentId: event.target.value })}><option value="">بدون قسم</option>{departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <div style={{flex:1}}><label>البريد (اختياري)</label><input type="email" value={lecturer.email} onChange={(event) => setLecturer({ ...lecturer, email: event.target.value })} placeholder="name@college.edu.eg"/></div>
      </div>
      <button className="login-submit" type="submit" disabled={busy || status !== "ready"}><Plus size={16}/> {lecturer.id ? "حفظ تعديل المحاضر" : "إضافة المحاضر"}</button>
    </form>
    <div style={{marginTop:10,maxHeight:180,overflow:"auto"}}>
      <strong style={{fontSize:12}}>المحاضرون المسجلون · {lecturers.length}</strong>
      {lecturers.map((item) => <p key={item.id} style={{fontSize:11,color:"#515766",display:"flex",gap:8,alignItems:"center",margin:"3px 0"}}>
        <b style={{fontWeight:600}}>{item.name}</b>
        <span style={{color:"#8a909b"}}>{departments.find((department) => department.id === item.departmentId)?.short ?? ""}</span>
        <button type="button" onClick={() => setLecturer({ id: item.id, name: item.name, departmentId: item.departmentId ?? "", email: item.email ?? "" })} style={{marginInlineStart:"auto",fontSize:10,background:"none",border:0,color:"#2f6b60",cursor:"pointer"}}>تعديل</button>
      </p>)}
      {!lecturers.length && status === "ready" && <p style={{fontSize:11,color:"#8a909b"}}>لا يوجد محاضرون بعد.</p>}
    </div>
    <div style={{marginTop:18,borderTop:"1px solid #edf0ed",paddingTop:12}}>
      <h2 style={{fontSize:15}}>{course.id ? "تعديل مقرر" : "إضافة مقرر"}</h2>
      <form className="login-form" onSubmit={async (event) => { event.preventDefault(); if (await send({ kind: "course", ...course })) setCourse({ id: "", code: "", title: "", departmentId: course.departmentId, credits: "" }); }}>
        <div style={{display:"flex",gap:8}}>
          <div style={{flex:1}}><label>كود المقرر</label><input required value={course.code} onChange={(event) => setCourse({ ...course, code: event.target.value })} placeholder="CS 204"/></div>
          <div style={{flex:2}}><label>اسم المقرر</label><input required value={course.title} onChange={(event) => setCourse({ ...course, title: event.target.value })} placeholder="قواعد البيانات"/></div>
        </div>
        <div style={{display:"flex",gap:8}}>
          <div style={{flex:2}}><label>القسم</label><select value={course.departmentId} onChange={(event) => setCourse({ ...course, departmentId: event.target.value })}><option value="">بدون قسم</option>{departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
          <div style={{flex:1}}><label>ساعات معتمدة</label><input type="number" min="1" max="12" value={course.credits} onChange={(event) => setCourse({ ...course, credits: event.target.value })} placeholder="3"/></div>
        </div>
        <button className="login-submit" type="submit" disabled={busy || status !== "ready"}><Plus size={16}/> {course.id ? "حفظ تعديل المقرر" : "إضافة المقرر"}</button>
      </form>
      <div style={{marginTop:10,maxHeight:180,overflow:"auto"}}>
        <strong style={{fontSize:12}}>المقررات المسجلة · {courses.length}</strong>
        {courses.map((item) => <p key={item.id} style={{fontSize:11,color:"#515766",display:"flex",gap:8,alignItems:"center",margin:"3px 0"}}>
          <span style={{color:"#8a909b",minWidth:56}}>{item.code}</span>
          <b style={{fontWeight:600}}>{item.title}</b>
          <button type="button" onClick={() => setCourse({ id: item.id, code: item.code, title: item.title, departmentId: item.departmentId ?? "", credits: item.credits ? String(item.credits) : "" })} style={{marginInlineStart:"auto",fontSize:10,background:"none",border:0,color:"#2f6b60",cursor:"pointer"}}>تعديل</button>
        </p>)}
        {!courses.length && status === "ready" && <p style={{fontSize:11,color:"#8a909b"}}>لا توجد مقررات بعد.</p>}
      </div>
    </div>
    {message && <p className="login-message" role="status">{message}</p>}
  </div></section></main>;
}
