"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity, AlertTriangle, ArrowDownLeft, ArrowLeft, ArrowUpLeft, Bell, BookOpen,
  CalendarDays, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  CircleHelp, Clock3, DoorOpen, Download, LayoutDashboard, LogOut, MapPin, Menu,
  GraduationCap, Plus, Search, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Users, Wrench, X,
} from "lucide-react";
import { demoData } from "@/lib/demo-data";
import { findConflicts } from "@/lib/conflicts";
import type { Department, Room, ScheduleData, Session } from "@/lib/types";
import { authClient } from "@/lib/auth-client";

const weekdays = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const hours = [9, 10, 11, 12, 13, 14, 15, 16, 17];
const hourLabel = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

type Modal = "session" | "maintenance" | null;

export default function Home() {
  const router = useRouter();
  const { data: authSession, isPending: authPending } = authClient.useSession();
  const [authReady, setAuthReady] = useState(false);
  const [data, setData] = useState<ScheduleData>(demoData);
  const [activeView, setActiveView] = useState("overview");
  const [department, setDepartment] = useState("all");
  const [day, setDay] = useState(6);
  const [weekFilter, setWeekFilter] = useState<"all" | 1 | 2>("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [bigFilter, setBigFilter] = useState<"all" | 1 | 2 | 3>("all");
  const [menuOpen, setMenuOpen] = useState(false);
  const [todayLabel, setTodayLabel] = useState("");
  useEffect(() => { if (!menuOpen) return; const close = (event: MouseEvent) => { if (!(event.target as HTMLElement).closest(".avatar-menu")) setMenuOpen(false); }; document.addEventListener("click", close); return () => document.removeEventListener("click", close); }, [menuOpen]);
  useEffect(() => { setTodayLabel(new Date().toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })); }, []);
  const [modal, setModal] = useState<Modal>(null);
  const [toast, setToast] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState({ title: "", course: "", departmentId: "ai", roomId: "A01", day: 0, week: 0 as 0 | 1 | 2, start: 9, end: 11, type: "محاضرة" as Session["type"], groupId: "ai-y1" });
  const [maintenanceDraft, setMaintenanceDraft] = useState({ roomId: "A01", startDate: "2026-11-09", endDate: "2026-11-10", reason: "" });
  const [checked, setChecked] = useState(false);
  const [storage, setStorage] = useState<"demo" | "supabase">("demo");

  const currentUser = authSession?.user as { name:string; campusRole?: string; departmentId?: string; groupId?: string } | undefined;

  useEffect(() => {
    if (authPending) return;
    if (!authSession) { router.replace("/login"); return; }
    if (currentUser?.campusRole === "student") { router.replace("/student"); return; }
    if (currentUser?.campusRole === "department_head") { router.replace("/approvals"); return; }
    if (currentUser?.departmentId) { setDepartment(currentUser.departmentId); setDraft((current) => ({ ...current, departmentId: currentUser.departmentId!, groupId: demoData.groups.find((group) => group.departmentId === currentUser.departmentId)?.id ?? current.groupId })); }
    setAuthReady(true);
  }, [authPending, authSession, currentUser?.campusRole, currentUser?.departmentId, router]);

  useEffect(() => {
    if (!authSession || !authReady) return;
    fetch("/api/schedule").then((r) => r.json()).then((remote) => {
      if (remote?.departments && remote?.rooms && remote?.sessions) {
        setData({ departments: remote.departments, rooms: remote.rooms, sessions: remote.sessions, groups: remote.groups ?? demoData.groups, published: remote.published ?? false, semester: remote.semester ?? demoData.semester });
        setStorage(remote.storage === "supabase" ? "supabase" : "demo");
      }
    }).catch(() => undefined);
  }, [authSession, authReady]);

  const rooms = data.rooms;
  const filteredSessions = useMemo(() => data.sessions.filter((item) => (department === "all" || item.departmentId === department) && (groupFilter === "all" || item.groupId === groupFilter) && (bigFilter === "all" || data.groups.find((g) => g.id === item.groupId)?.bigGroup === bigFilter) && (weekFilter === "all" || !item.week || item.week === weekFilter) && item.day === day), [data.sessions, data.groups, day, department, groupFilter, bigFilter, weekFilter]);
  const lanes = useMemo(() => {
    const sorted = [...filteredSessions].sort((a, b) => a.start - b.start || a.end - b.end);
    const ends: number[] = []; const lane = new Map<string, number>();
    for (const item of sorted) { let i = ends.findIndex((end) => end <= item.start); if (i < 0) { i = ends.length; ends.push(0); } ends[i] = item.end; lane.set(item.id, i); }
    return { lane, count: Math.max(1, ends.length) };
  }, [filteredSessions]);
  const totalConflicts = useMemo(() => {
    let count = 0;
    for (const session of data.sessions) count += findConflicts(session, data.sessions.filter((other) => other.id !== session.id), rooms).length;
    return Math.ceil(count / 2);
  }, [data.sessions, rooms]);
  const availableRooms = rooms.filter((room) => room.state === "available").length;
  const dayUse = Math.min(100, Math.round((data.sessions.filter((item) => item.day === day).length / 6) * 100));

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  }

  async function save(next: ScheduleData) {
    try {
      const response = await fetch("/api/schedule", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(next) });
      const result = await response.json();
      if (!response.ok) { notify(result.error ?? "تعذر الحفظ في قاعدة البيانات."); return false; }
      setData(next); setStorage("supabase"); return true;
    } catch { notify("لم نتمكن من الاتصال بقاعدة البيانات."); return false; }
  }

  function checkDraft() {
    setChecked(true);
    if (!draft.title || !draft.course || draft.end <= draft.start) return;
    const candidate: Session = { ...draft, week: draft.week || undefined, id: "preview", instructor: "منسق القسم", day: Number(draft.day), start: Number(draft.start), end: Number(draft.end) };
    const issues = findConflicts(candidate, data.sessions, rooms);
    if (issues.length) notify(`وجدنا ${issues.length} تعارضًا. عدّل المكان أو الوقت قبل الإضافة.`);
    else notify("الموعد متاح. يمكنك إضافة المحاضرة إلى المسودة.");
  }

  async function addSession(event: React.FormEvent) {
    event.preventDefault();
    const candidate: Session = { ...draft, week: draft.week || undefined, id: `s${Date.now()}`, instructor: currentUser?.name ?? "مسؤول الجدول", day: Number(draft.day), start: Number(draft.start), end: Number(draft.end), status: "draft" };
    const issues = findConflicts(candidate, data.sessions, rooms);
    if (!draft.title || !draft.course || candidate.end <= candidate.start || issues.length) {
      setChecked(true);
      if (issues.length) notify("لا يمكن الإضافة. راجع تعارض المكان أو حالة الصيانة.");
      return;
    }
    const saved = await save({ ...data, sessions: [...data.sessions, candidate], published: false });
    if (!saved) return;
    setModal(null);
    setChecked(false);
    notify("أُضيفت المحاضرة إلى مسودة الجدول.");
  }

  async function setMaintenance(event: React.FormEvent) {
    event.preventDefault();
    const selected = rooms.find((room) => room.id === maintenanceDraft.roomId);
    if (!selected || !maintenanceDraft.reason.trim()) { notify("اكتب سبب الصيانة وحدد التاريخين."); return; }
    const response = await fetch("/api/maintenance", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(maintenanceDraft) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { notify(result.error ?? "تعذر حفظ الصيانة."); return; }
    setData((current) => ({ ...current, rooms: current.rooms.map((room) => room.id === selected.id ? { ...room, state: maintenanceDraft.startDate <= new Date().toISOString().slice(0,10) && maintenanceDraft.endDate >= new Date().toISOString().slice(0,10) ? "maintenance" : "available", note: maintenanceDraft.reason, maintenance: [...(room.maintenance ?? []), result.maintenance] } : room) }));
    setModal(null);
    notify(result.affected?.length ? `تأثير الصيانة: ${result.affected.length} موعدًا مسجلًا على القاعة خلال الفترة.` : "تم تسجيل فترة الصيانة.");
  }

  async function publish() {
    const ids = data.sessions.filter((item) => item.departmentId === currentUser?.departmentId && item.status === "draft").map((item) => item.id);
    if (!ids.length) { notify("لا توجد مسودات لإرسالها للمراجعة."); return; }
    if (totalConflicts > 0) { notify(`تعذر الإرسال: أصلح ${totalConflicts} تعارضات أولًا.`); setActiveView("conflicts"); return; }
    const response = await fetch("/api/schedule", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "submit", sessionIds: ids }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { notify(result.error ?? "تعذر إرسال الجدول للمراجعة."); return; }
    setData((current) => ({ ...current, sessions: current.sessions.map((item) => ids.includes(item.id) ? { ...item, status: "submitted" } : item) }));
    notify("أُرسل جدول القسم إلى رئيس القسم للاعتماد.");
  }

  const navItems = [
    { id: "overview", label: "نظرة عامة", icon: LayoutDashboard },
    { id: "schedule", label: "الجداول الدراسية", icon: CalendarDays },
    { id: "conflicts", label: "التعارضات", icon: ShieldCheck, count: totalConflicts },
    { id: "rooms", label: "القاعات والأماكن", icon: DoorOpen },
  ];

  if (!authReady) return <main className="auth-loading">جارٍ فتح مساحة الجداول…</main>;

  return (
    <main className="app-shell" dir="rtl">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand"><div className="brand-mark"><CalendarDays size={19} strokeWidth={2.3} /></div><span>مَوعد</span><span className="brand-en">MAW3ED</span></div>
        <div className="side-caption">مساحة العمل</div>
        <div className="workspace"><div className="campus-seal">ح</div><div className="workspace-copy"><strong>كلية حلوان التكنولوجية الدولية</strong><span>مساحة منسقي الجداول</span></div></div>
        {currentUser?.campusRole === "system_admin" && <div className="admin-box"><div className="side-caption" style={{marginTop:22}}>إدارة النظام</div><a className="admin-create" href="/admin/accounts"><span>＋</span> إنشاء حساب جديد</a><nav className="side-nav admin-nav"><a className="nav-item" href="/admin/accounts"><Users size={18} /><span>إدارة الحسابات</span></a><a className="nav-item" href="/admin/review"><ShieldCheck size={18} /><span>مراجعة ونشر الجداول</span></a><a className="nav-item" href="/admin/rooms"><DoorOpen size={18} /><span>إدارة القاعات</span></a><a className="nav-item" href="/admin/students"><GraduationCap size={18} /><span>الطلاب المسجلون</span></a></nav></div>}
        <div className="side-caption side-label">القائمة الرئيسية</div>
        <nav className="side-nav">
          {navItems.map(({ id, label, icon: Icon, count }) => <button key={id} className={`nav-item ${activeView === id ? "active" : ""}`} onClick={() => { setActiveView(id); setMobileNav(false); }}><Icon size={18} /><span>{label}</span>{count ? <span className="nav-count">{count}</span> : null}</button>)}
        </nav>
        <div className="side-divider" />
        <div className="side-caption">الأقسام المشاركة <span>٧</span></div>
        <div className="department-list">{data.departments.map((item) => <button key={item.id} className="department-row" onClick={() => { setDepartment(department === item.id ? "all" : item.id); setActiveView("schedule"); }}><i style={{ background: item.color }} /><span>{item.name}</span><small>{data.sessions.filter((session) => session.departmentId === item.id).length}</small></button>)}</div>
        <div className="side-bottom"><button className="help-link" onClick={() => notify("للمساعدة: تواصل مع مسؤول النظام في الكلية.")}><CircleHelp size={17} /><span>مركز المساعدة</span></button><div className="user-chip"><div className="avatar">م</div><div><strong>{currentUser?.name ?? "مستخدم الكلية"}</strong><span>{currentUser?.campusRole === "schedule_coordinator" ? "مسؤول جدول" : currentUser?.campusRole === "system_admin" ? "مسؤول النظام" : "مستخدم الكلية"}</span></div><button aria-label="تسجيل الخروج" onClick={() => { authClient.signOut().then(() => router.replace("/login")); }}><LogOut size={16}/></button></div></div>
      </aside>

      <section className="main-area">
        <header className="topbar"><button className="mobile-menu icon-button" onClick={() => setMobileNav(!mobileNav)} aria-label="القائمة"><Menu size={20}/></button><div className="crumb"><span>إدارة الجداول</span><ChevronLeft size={14}/><strong>{navItems.find((item) => item.id === activeView)?.label ?? "نظرة عامة"}</strong></div><div className="top-actions">{currentUser?.campusRole === "system_admin" && <a className="admin-create admin-create-top" href="/admin/accounts">＋ إنشاء حساب</a>}<div className="semester-picker"><span className="semester-dot"/>{data.semester}</div><button className="icon-button notification-button" aria-label="الإشعارات" onClick={() => notify("لا توجد إشعارات جديدة.")}><Bell size={18}/><i/></button><div className="avatar-menu"><button className="top-avatar" aria-label="الحساب" aria-expanded={menuOpen} onClick={()=>setMenuOpen(!menuOpen)}>{(currentUser?.name ?? "م").trim().slice(0,1).toUpperCase()}</button>{menuOpen&&<div className="avatar-popover" role="menu"><strong>{currentUser?.name ?? "مستخدم الكلية"}</strong><span>{currentUser?.campusRole === "system_admin" ? "مسؤول النظام" : currentUser?.campusRole === "schedule_coordinator" ? "مسؤول جدول" : "مستخدم الكلية"}</span><button role="menuitem" onClick={()=>{authClient.signOut().then(()=>router.replace("/login"))}}><LogOut size={15}/> تسجيل الخروج</button></div>}</div></div></header>

        <div className="page-content">
          <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> {todayLabel} <span className="eyebrow-sep">/</span> الفصل الدراسي الأول</div><h1>{activeView === "overview" ? "كل الجداول، في مكان واحد." : activeView === "schedule" ? "الجداول الدراسية" : activeView === "conflicts" ? "مركز التعارضات" : activeView === "rooms" ? "القاعات والأماكن" : "نظرة عامة"}</h1><p>{activeView === "overview" ? "تابعي توزيع القاعات واعتمدي الجداول بثقة، قبل ما تبدأ المحاضرات." : "نسخة موحدة يتابعها منسقو الأقسام السبعة."}</p></div><div className="heading-actions"><button className="button button-secondary" onClick={() => { const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }); const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "maw3ed-schedule.json"; link.click(); URL.revokeObjectURL(link.href); }}><Download size={16}/> تصدير الجدول</button><button className="button button-secondary" onClick={publish}><Check size={16}/> إرسال للاعتماد</button><button className="button button-primary" onClick={() => { setChecked(false); setModal("session"); }}><Plus size={17}/> إضافة موعد</button></div></div>

          {activeView === "overview" && <>
            <div className="summary-grid">
              <div className="summary-card"><div className="summary-top"><span>إجمالي المحاضرات</span><span className="summary-icon purple"><BookOpen size={18}/></span></div><div className="summary-number">{data.sessions.length}<small>موعد</small></div><div className="summary-foot"><span>الأسبوع الأول والثاني</span><div className="mini-bars">{[29,46,34,56,39,69,45,76,52,63,46,84].map((h,i)=><i key={i} style={{height:`${h}%`,opacity: .42 + i/24}}/>)}</div></div></div>
              <div className={`summary-card ${totalConflicts ? "summary-warn" : ""}`}><div className="summary-top"><span>تعارضات القاعات</span><span className={`summary-icon ${totalConflicts ? "orange" : "green"}`}><AlertTriangle size={18}/></span></div><div className="summary-number">{totalConflicts}<small>تعارض</small></div><div className="summary-foot"><span className={totalConflicts ? "status-warn" : "status-ok"}><i/> {totalConflicts ? "تحتاج إلى مراجعة" : "كل شيء منظم"}</span><button className="text-link" onClick={() => setActiveView("conflicts")}>عرض التفاصيل <ArrowLeft size={14}/></button></div></div>
              <div className="summary-card"><div className="summary-top"><span>القاعات المتاحة</span><span className="summary-icon teal"><DoorOpen size={18}/></span></div><div className="summary-number">{availableRooms}<small>من {rooms.length} قاعة</small></div><div className="summary-foot"><span className="status-maint"><Wrench size={13}/> {rooms.length - availableRooms} تحت الصيانة</span><div className="progress-line"><i style={{width:`${Math.round(availableRooms/rooms.length*100)}%`}}/></div></div></div>
              <div className="summary-card"><div className="summary-top"><span>الأقسام المشاركة</span><span className="summary-icon blue"><LayoutDashboard size={18}/></span></div><div className="summary-number">{data.departments.length}<small>أقسام</small></div><div className="summary-foot"><div className="avatar-stack">{data.departments.slice(0,5).map((d)=><span key={d.id} style={{background:d.color}}>{d.short.slice(0,1)}</span>)}<b>+٢</b></div><span>على نسخة موحدة</span></div></div>
            </div>

            <div className="content-grid"><section className="panel timetable-panel"><div className="panel-header"><div><div className="panel-overline">الأسبوع الحالي</div><h2>نظرة سريعة على الجدول</h2></div><div className="panel-tools"><button className="filter-button" onClick={() => setFilterOpen(!filterOpen)}><SlidersHorizontal size={15}/>{department === "all" ? "كل الأقسام" : data.departments.find((d)=>d.id===department)?.short}<ChevronDown size={14}/></button>{filterOpen && <div className="filter-menu">{[{id:"all",name:"كل الأقسام"},...data.departments].map((d)=><button key={d.id} onClick={()=>{setDepartment(d.id);setFilterOpen(false)}}>{d.name}</button>)}</div>}<button className="view-all" onClick={()=>setActiveView("schedule")}>عرض الجدول كاملًا <ArrowLeft size={14}/></button></div></div><div className="timetable-filters"><div className="week-switch" role="group" aria-label="الأسبوع">{([["all","كل الأسابيع"],[1,"الأسبوع الأول"],[2,"الأسبوع الثاني"]] as const).map(([value,label])=><button key={String(value)} type="button" className={weekFilter===value?"selected":""} onClick={()=>setWeekFilter(value)}>{label}</button>)}</div><label className="group-pick"><span>المجموعة الكبيرة</span><select value={String(bigFilter)} onChange={(e)=>{setBigFilter(e.target.value==="all"?"all":Number(e.target.value) as 1|2|3);setGroupFilter("all");}}><option value="all">الكل</option>{[1,2,3].map((n)=><option key={n} value={n}>المجموعة الكبيرة {n}</option>)}</select></label><label className="group-pick"><span>السكشن</span><select value={groupFilter} onChange={(e)=>setGroupFilter(e.target.value)}><option value="all">كل المجموعات</option>{data.groups.filter((g)=>(department==="all"||g.departmentId===department)&&(bigFilter==="all"||g.bigGroup===bigFilter)).map((g)=><option key={g.id} value={g.id}>{data.departments.find((d)=>d.id===g.departmentId)?.short} · {g.label}</option>)}</select></label></div><div className="weekday-tabs">{weekdays.map((name,index)=><button key={name} className={day===index?"selected":""} onClick={()=>setDay(index)}><span>{name}</span><small>{data.sessions.filter((session)=>session.day===index && (department==="all"||session.departmentId===department)).length} محاضرة</small></button>)}</div><div className="timetable"><div className="time-column"><span className="time-head">الوقت</span>{hours.map((hour)=><div className="time-cell" key={hour}>{hourLabel(hour)}</div>)}</div><div className="schedule-column"><div className="schedule-head"><span>{weekdays[day]}</span><span className="today-tag">اليوم</span></div><div className="schedule-canvas">{hours.map((hour)=><div className="grid-hour" key={hour}/>)}{filteredSessions.map((session)=>{const dep=data.departments.find((item)=>item.id===session.departmentId);const room=rooms.find((item)=>item.id===session.roomId);const top=(session.start-9)*70;const height=(session.end-session.start)*70-6;return <div className="session-block" key={session.id} title={`${session.title} · ${session.instructor} · ${data.groups.find((g)=>g.id===session.groupId)?.label??""}`} style={{top:`${top+4}px`,height:`${height}px`,right:`${(lanes.lane.get(session.id)??0)*100/lanes.count}%`,width:`calc(${100/lanes.count}% - 4px)`,left:"auto",overflow:"hidden",borderRightColor:dep?.color,background:`${dep?.color}12`,color:dep?.color}}><strong>{session.title}</strong><span>{data.groups.find((g)=>g.id===session.groupId)?.section?`م${data.groups.find((g)=>g.id===session.groupId)?.section} · `:""}{session.type}{session.week?` · أ${session.week}`:""}</span><small><MapPin size={12}/>{room?.name}</small></div>})}{filteredSessions.length===0&&<div className="empty-day">لا توجد محاضرات لهذا القسم اليوم</div>}</div></div></div><div className="timetable-footer"><span><i className="legend-dot"/> استخدام القاعات اليوم</span><div className="utilization"><div className="util-track"><i style={{width:`${dayUse}%`}}/></div><b>{dayUse}%</b></div></div></section>

            <aside className="right-stack"><section className={`panel alert-panel ${totalConflicts?"has-alert":""}`}><div className="alert-heading"><div className="alert-icon"><AlertTriangle size={18}/></div><span className="alert-kicker">تحتاج انتباهك</span><span className="alert-count">{totalConflicts}</span></div><h2>{totalConflicts ? `${totalConflicts} تعارض${totalConflicts>1?"ات":""} في الجدول` : "الجدول خالٍ من التعارضات"}</h2><p>{totalConflicts ? "هناك مواعيد تستخدم المكان نفسه في الوقت نفسه. راجعيها قبل نشر الجدول." : "كل المواعيد تستخدم أماكن متاحة."}</p>{totalConflicts>0&&<div className="alert-item"><span className="alert-item-mark">!</span><div><strong>تعارض بين قسمين</strong><span>تحليل النظم · قاعة المعرفة</span></div><button aria-label="عرض" onClick={()=>setActiveView("conflicts")}><ArrowLeft size={15}/></button></div>}<button className="alert-cta" onClick={()=>setActiveView("conflicts")}>{totalConflicts?"مراجعة التعارضات":"عرض تقرير الجدول"}<ArrowLeft size={15}/></button></section>
              <section className="panel maintenance-panel"><div className="panel-header compact"><div><div className="panel-overline">حالة الأماكن</div><h2>صيانة القاعات</h2></div><button className="small-icon-button" onClick={()=>setModal("maintenance")} aria-label="إدارة الصيانة"><Plus size={17}/></button></div><div className="maintenance-list">{rooms.filter((room)=>room.state==="maintenance").map((room)=><div className="maintenance-item" key={room.id}><div className="maintenance-symbol"><Wrench size={15}/></div><div className="maintenance-copy"><strong>{room.name}</strong><span>{room.note}</span></div><span className="maintenance-status">صيانة</span></div>)}{rooms.every((room)=>room.state!=="maintenance")&&<div className="empty-maintenance">كل القاعات جاهزة للاستخدام <CheckCircle2 size={16}/></div>}</div><button className="panel-link" onClick={()=>setActiveView("rooms")}>كل القاعات <ArrowLeft size={14}/></button></section></aside></div>

            <section className="panel departments-panel"><div className="panel-header compact"><div><div className="panel-overline">نشاط الأقسام</div><h2>ملخص المشاركة</h2></div><button className="view-all" onClick={()=>setActiveView("schedule")}>كل الجداول <ArrowLeft size={14}/></button></div><div className="department-metrics">{data.departments.map((item)=>{const count=data.sessions.filter((s)=>s.departmentId===item.id).length;return <button className="department-metric" key={item.id} onClick={()=>{setDepartment(item.id);setActiveView("schedule")}}><span className="dept-initial" style={{color:item.color,background:`${item.color}18`}}>{item.short.slice(0,1)}</span><span className="dept-detail"><strong>{item.name}</strong><small>{count} مواعيد مسجلة</small></span><span className="dept-bar"><i style={{width:`${Math.max(count*12,12)}%`,background:item.color}}/></span><span className="dept-total">{count}</span><ChevronLeft size={15}/></button>})}</div></section>
          </>}

          {activeView === "schedule" && <section className="panel full-panel"><div className="panel-header"><div><div className="panel-overline">عرض موحد</div><h2>{department==="all"?"كل جداول الأقسام":data.departments.find((d)=>d.id===department)?.name}</h2></div><div className="panel-tools"><label className="search-box"><Search size={15}/><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="ابحث عن محاضرة أو قاعة"/></label><button className="filter-button" onClick={()=>setDepartment("all")}><SlidersHorizontal size={15}/> {department==="all"?"كل الأقسام":"إظهار الكل"}</button></div></div><div className="schedule-table-wrap"><table className="schedule-table"><thead><tr><th>الموعد</th><th>الأسبوع</th><th>المجموعة</th><th>المقرر</th><th>القسم</th><th>النوع</th><th>القاعة</th><th>المحاضر</th><th>حالة الاعتماد</th></tr></thead><tbody>{data.sessions.filter((s)=>(department==="all"||s.departmentId===department)&&`${s.title} ${s.course} ${rooms.find((r)=>r.id===s.roomId)?.name}`.toLowerCase().includes(search.toLowerCase())).map((s)=><tr key={s.id}><td><strong>{weekdays[s.day]}</strong><small dir="ltr" style={{display:"inline-block"}}>{hourLabel(s.start)} – {hourLabel(s.end)}</small></td><td>{s.week?`أسبوع ${s.week}`:"كل أسبوع"}</td><td>{data.groups.find((g)=>g.id===s.groupId)?.label??"-"}</td><td><strong>{s.title}</strong><small>{s.course}</small></td><td><span className="dept-table"><i style={{background:data.departments.find((d)=>d.id===s.departmentId)?.color}}/>{data.departments.find((d)=>d.id===s.departmentId)?.name}</span></td><td>{s.type}</td><td><span className="room-table"><MapPin size={14}/>{rooms.find((r)=>r.id===s.roomId)?.name}</span></td><td>{s.instructor}</td><td><span className={`approval-chip approval-${s.status??"draft"}`}>{s.status==="published"?"منشور":s.status==="approved"?"معتمد":s.status==="submitted"?"بانتظار الاعتماد":"مسودة"}</span>{s.note&&<small>{s.note}</small>}</td></tr>)}</tbody></table></div></section>}

          {activeView === "conflicts" && <section className="panel full-panel"><div className="panel-header"><div><div className="panel-overline">فحص تلقائي قبل النشر</div><h2>{totalConflicts?`${totalConflicts} تعارضات تحتاج حلًا`:"لا توجد تعارضات"}</h2></div><span className={`schedule-status ${totalConflicts?"status-review":"status-ready"}`}><i/>{totalConflicts?"مسودة للمراجعة":"جاهز للنشر"}</span></div>{totalConflicts===0?<div className="all-clear"><div><CheckCircle2 size={25}/></div><h3>كل المواعيد متوافقة</h3><p>فحصنا جميع أيام الأسبوع وتأكدنا من توفر القاعات قبل النشر.</p><button className="button button-primary" onClick={publish}><Check size={16}/> نشر الجدول</button></div>:<div className="conflict-list">{data.sessions.flatMap((session)=>findConflicts(session,data.sessions.filter((other)=>other.id!==session.id),rooms).map((issue,index)=><div className="conflict-row" key={`${session.id}-${index}`}><div className="conflict-symbol"><AlertTriangle size={18}/></div><div className="conflict-main"><strong>{issue.kind==="maintenance"?"قاعة غير متاحة":`تداخل في ${rooms.find((r)=>r.id===session.roomId)?.name}`}</strong><p>{session.title} · {data.departments.find((d)=>d.id===session.departmentId)?.name} · {weekdays[session.day]} {hourLabel(session.start)}–{hourLabel(session.end)}</p><small>{issue.message}</small></div><button className="button button-secondary" onClick={()=>{setDraft({...draft,title:session.title,course:session.course,departmentId:session.departmentId,groupId:session.groupId??draft.groupId,week:(session.week??0) as 0|1|2,roomId:session.roomId,day:session.day,start:session.start,end:session.end,type:session.type});setModal("session")}}>تعديل الموعد</button></div>))}</div>}</section>}

          {activeView === "rooms" && <section className="panel full-panel"><div className="panel-header"><div><div className="panel-overline">المباني والقاعات</div><h2>إدارة الأماكن</h2></div><button className="button button-secondary" onClick={()=>setModal("maintenance")}><Wrench size={15}/> تحديث حالة الصيانة</button></div><div className="room-grid">{rooms.map((room)=><div className={`room-card ${room.state==="maintenance"?"room-offline":""}`} key={room.id}><div className="room-card-top"><div className="room-symbol"><DoorOpen size={19}/></div><span className={room.state==="maintenance"?"maintenance-status":"room-open"}>{room.state==="maintenance"?"تحت الصيانة":"متاحة"}</span></div><h3>{room.name}</h3><p>{room.building}</p><div className="room-card-foot"><span><Activity size={14}/> {room.capacity ? `سعة ${room.capacity} طالب` : "السعة غير محددة"}</span><button onClick={()=>{setMaintenanceDraft({roomId:room.id,startDate:new Date().toISOString().slice(0,10),endDate:new Date(Date.now()+86400000).toISOString().slice(0,10),reason:room.note??""});setModal("maintenance")}}>إضافة فترة صيانة</button></div>{room.maintenance?.map((entry)=><div className="room-note" key={entry.id}><Wrench size={13}/>{entry.reason} · {entry.startDate}–{entry.endDate} · سجلها {entry.recordedBy}</div>)}{room.note&&!room.maintenance?.length&&<div className="room-note">{room.note}</div>}</div>)}</div></section>}

          <footer className="page-footer"><span><i className="footer-live"/> آخر تحديث: الآن</span><span>مَوعد للمنسقين <b>·</b> نسخة مشتركة لحسابات الكلية</span></footer>
        </div>
      </section>

      {mobileNav&&<button className="nav-scrim" aria-label="إغلاق القائمة" onClick={()=>setMobileNav(false)}/>}
      {modal&&<div className="modal-backdrop" onClick={()=>setModal(null)}><section className="modal" onClick={(e)=>e.stopPropagation()}><div className="modal-top"><div><div className="panel-overline">{modal==="session"?"موعد جديد":"تحديث حالة المكان"}</div><h2>{modal==="session"?"إضافة إلى الجدول":"إدارة صيانة القاعات"}</h2></div><button className="small-icon-button" onClick={()=>setModal(null)} aria-label="إغلاق"><X size={18}/></button></div>{modal==="session"?<form className="modal-form" onSubmit={addSession}><label>اسم المقرر<input value={draft.title} onChange={(e)=>setDraft({...draft,title:e.target.value})} placeholder="مثال: قواعد البيانات" required/></label><div className="form-row"><label>كود المقرر<input value={draft.course} onChange={(e)=>setDraft({...draft,course:e.target.value})} placeholder="CS 204" required/></label><label>القسم<select value={draft.departmentId} onChange={(e)=>setDraft({...draft,departmentId:e.target.value,groupId:data.groups.find((g)=>g.departmentId===e.target.value)?.id??""})}>{data.departments.map((d)=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label></div><div className="form-row"><label>اليوم<select value={draft.day} onChange={(e)=>setDraft({...draft,day:Number(e.target.value)})}>{weekdays.map((w,i)=><option key={w} value={i}>{w}</option>)}</select></label><label>نوع المحاضرة<select value={draft.type} onChange={(e)=>setDraft({...draft,type:e.target.value as Session["type"]})}><option>محاضرة</option><option>سكشن</option><option>معمل</option></select></label></div><label>الأسبوع<select value={draft.week} onChange={(e)=>setDraft({...draft,week:Number(e.target.value) as 0|1|2})}><option value={0}>كل أسبوع</option><option value={1}>الأسبوع الأول</option><option value={2}>الأسبوع الثاني</option></select></label><div className="form-row"><label>من الساعة<select value={draft.start} onChange={(e)=>setDraft({...draft,start:Number(e.target.value)})}>{hours.map((h)=><option key={h} value={h}>{hourLabel(h)}</option>)}</select></label><label>إلى الساعة<select value={draft.end} onChange={(e)=>setDraft({...draft,end:Number(e.target.value)})}>{[...hours.slice(1),18].map((h)=><option key={h} value={h}>{hourLabel(h)}</option>)}</select></label></div><label>المجموعة الدراسية<select value={draft.groupId} onChange={(e)=>setDraft({...draft,groupId:e.target.value})}>{data.groups.filter((group)=>group.departmentId===draft.departmentId).map((group)=><option key={group.id} value={group.id}>{group.label}</option>)}</select></label><label>القاعة<select value={draft.roomId} onChange={(e)=>setDraft({...draft,roomId:e.target.value})}>{rooms.map((room)=><option key={room.id} value={room.id}>{room.name} {room.state==="maintenance"?"· تحت الصيانة":""}</option>)}</select></label>{checked&&findConflicts({...draft,week:draft.week||undefined,id:"preview",instructor:"",day:Number(draft.day),start:Number(draft.start),end:Number(draft.end)},data.sessions,rooms).map((item,i)=><div className="form-error" key={i}><AlertTriangle size={15}/>{item.message}</div>)}<div className="modal-actions"><button type="button" className="button button-secondary" onClick={checkDraft}><ShieldCheck size={16}/> فحص التوفر</button><button type="submit" className="button button-primary"><Plus size={16}/> إضافة الموعد</button></div></form>:<form className="modal-form" onSubmit={setMaintenance}><p className="modal-hint">تظهر حالة الصيانة مباشرة لكل المنسقين وتمنع حجز القاعة أثناء فترة الإصلاح.</p><label>اختر القاعة<select value={maintenanceDraft.roomId} onChange={(e)=>setMaintenanceDraft({...maintenanceDraft,roomId:e.target.value})}>{rooms.map((room)=><option key={room.id} value={room.id}>{room.name} · {room.state==="maintenance"?"تحت الصيانة":"متاحة"}</option>)}</select></label><div className="form-row"><label>من تاريخ<input type="date" value={maintenanceDraft.startDate} onChange={(e)=>setMaintenanceDraft({...maintenanceDraft,startDate:e.target.value})} required/></label><label>إلى تاريخ<input type="date" value={maintenanceDraft.endDate} onChange={(e)=>setMaintenanceDraft({...maintenanceDraft,endDate:e.target.value})} required/></label></div><label>سبب الصيانة<input value={maintenanceDraft.reason} onChange={(e)=>setMaintenanceDraft({...maintenanceDraft,reason:e.target.value})} placeholder="مثال: صيانة التكييف" required/></label><div className="maintenance-info"><Wrench size={17}/><span>سيُحفظ السبب والتاريخان واسم المسجل في سجل الصيانة المشترك.</span></div><div className="modal-actions"><button type="button" className="button button-secondary" onClick={()=>setModal(null)}>إلغاء</button><button type="submit" className="button button-primary"><Check size={16}/> حفظ الحالة</button></div></form>}</section></div>}
      {toast&&<div className="toast"><CheckCircle2 size={17}/>{toast}<button onClick={()=>setToast("")} aria-label="إغلاق"><X size={14}/></button></div>}
    </main>
  );
}
