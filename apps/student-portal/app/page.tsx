"use client";

import { useEffect, useMemo, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { Session } from "@supabase/supabase-js";
import { buildIcs, downloadIcs, scheduleSnapshot, diffSnapshots } from "../lib/ics";
import { formatTime } from "../../../lib/time";
import { ArrowLeft, Bell, Download, BookOpen, CalendarDays, Clock3, DoorOpen, GraduationCap, LogOut, Mail, MapPin, Search, ShieldCheck, UserRound } from "lucide-react";

type CampusUser = { id: string; name: string; email: string; campusRole: string; departmentId?: string; groupId?: string };
type ClassSession = { id: string; title: string; course: string; type: string; day: number; week?: number; start: number; end: number; roomId: string; instructor: string };
type RegGroup = { id: string; departmentId: string; year: number; section: number; bigGroup: number | null; label: string };
type RegOptions = { departments: { id: string; name: string }[]; groups: RegGroup[] };
const yearNames: Record<number, string> = { 1: "الفرقة الأولى", 2: "الفرقة الثانية", 3: "الفرقة الثالثة", 4: "الفرقة الرابعة" };
type Schedule = { semester: string; departments: { id: string; name: string }[]; groups: { id: string; label: string }[]; rooms: { id: string; name: string; building: string }[]; sessions: ClassSession[]; weekAnchor?: string };

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const supabase = createBrowserClient(url, key);
const dayOrder = [6, 0, 1, 2, 3, 4, 5];
function currentWeek(anchor: string): 1 | 2 {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  const n = Math.floor(Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${anchor}T00:00:00Z`)) / 86400000) / 7);
  return Math.abs(n) % 2 === 0 ? 1 : 2;
}
const weekdays = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
// A calendar date belongs to week 1 or week 2 of the timetable: the anchor date
// starts week 1 and the parity of the weeks since then decides.
function weekOfDate(date: string, anchor: string): 1 | 2 {
  const weeks = Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${anchor}T00:00:00Z`)) / 86400000 / 7);
  return Math.abs(weeks) % 2 === 0 ? 1 : 2;
}
const pad2 = (value: number) => String(value).padStart(2, "0");
const todayKey = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

async function campusRequest(action: string, session: Session, extra: Record<string, unknown> = {}) {
  const response = await fetch(`${url}/functions/v1/campus-api`, {
    method: "POST", cache: "no-store",
    headers: { "content-type": "application/json", apikey: key, authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ action, ...extra }),
  });
  return { response, data: await response.json().catch(() => ({})) };
}

export default function StudentPortal() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<CampusUser | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "reset">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [studentCode, setStudentCode] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [nationalId, setNationalId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [year, setYear] = useState("");
  const [groupId, setGroupId] = useState("");
  const [options, setOptions] = useState<RegOptions | null>(null);
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("all");
  const [week, setWeek] = useState<1 | 2>(1);
  const [view, setView] = useState<"week" | "month">("week");
  const [monthCursor, setMonthCursor] = useState(() => {
    const [year, month] = todayKey().split("-").map(Number);
    return { year, month: month - 1 };
  });
  const weekAnchor = schedule?.weekAnchor;
  useEffect(() => { if (weekAnchor) setWeek(currentWeek(weekAnchor)); }, [weekAnchor]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [checking, setChecking] = useState(true);
  const [unconfirmed, setUnconfirmed] = useState(false);
  async function resendConfirmation() {
    setBusy(true);
    const sent = await supabase.auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/` } });
    setMessage(sent.error ? "استنى دقيقة وحاول مرة تانية." : "بعتنا رابط تأكيد جديد. راجع بريدك والـSpam.");
    setBusy(false);
  }

  useEffect(() => {
    void fetch(`${url}/functions/v1/campus-api`, { method: "POST", cache: "no-store", headers: { "content-type": "application/json", apikey: key }, body: JSON.stringify({ action: "registration-options" }) })
      .then((r) => r.ok ? r.json() : null).then((d) => { if (d?.departments) { setOptions(d as RegOptions); setDepartmentId(d.departments[0]?.id ?? ""); } }).catch(() => undefined);
  }, []);
  const years = useMemo(() => [...new Set((options?.groups ?? []).filter((g) => g.departmentId === departmentId).map((g) => g.year))].sort(), [options, departmentId]);
  const sections = useMemo(() => (options?.groups ?? []).filter((g) => g.departmentId === departmentId && String(g.year) === year).sort((a, b) => a.section - b.section), [options, departmentId, year]);
  useEffect(() => { if (years.length && !years.map(String).includes(year)) setYear(String(years[0])); }, [years, year]);
  useEffect(() => { if (sections.length && !sections.some((g) => g.id === groupId)) setGroupId(sections[0].id); }, [sections, groupId]);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => { setSession(data.session); setChecking(false); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => { setSession(next); if (event === "PASSWORD_RECOVERY") { setMode("reset"); setMessage(""); } });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    if (!session) { setProfile(null); setSchedule(null); return; }
    void (async () => {
      const account = await campusRequest("profile", session);
      if (!active) return;
      if (!account.response.ok || !account.data?.user) { setProfile(null); setSchedule(null); return; }
      const user = account.data.user as CampusUser;
      if (user.campusRole !== "student") {
        await supabase.auth.signOut();
        if (!active) return;
        setSession(null);
        setMessage("هذه البوابة مخصصة للطلاب. استخدم بوابة إدارة الكلية لحسابات المسؤولين.");
        setProfile(null);
        setSchedule(null);
        return;
      }
      setProfile(user);
      const result = await campusRequest("schedule-get", session);
      if (active && result.response.ok) setSchedule(result.data as Schedule);
    })().catch(() => { if (active) setMessage("تعذر الاتصال الآن. حاول مرة أخرى."); });
    return () => { active = false; };
  }, [session]);

  const visible = useMemo(() => (schedule?.sessions ?? []).filter((item) =>
    (!item.week || item.week === week) && (day === "all" || item.day === Number(day)) &&
    `${item.title} ${item.course} ${item.roomId} ${schedule?.rooms.find((room) => room.id === item.roomId)?.name ?? ""}`.toLowerCase().includes(search.toLowerCase()),
  ).sort((a, b) => dayOrder.indexOf(a.day) - dayOrder.indexOf(b.day) || a.start - b.start), [schedule, day, search, week]);

  const monthCells = useMemo(() => {
    const first = new Date(Date.UTC(monthCursor.year, monthCursor.month, 1));
    const daysInMonth = new Date(Date.UTC(monthCursor.year, monthCursor.month + 1, 0)).getUTCDate();
    const cells: (string | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
    for (let day = 1; day <= daysInMonth; day += 1) cells.push(`${monthCursor.year}-${pad2(monthCursor.month + 1)}-${pad2(day)}`);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [monthCursor]);
  const monthTitle = new Date(Date.UTC(monthCursor.year, monthCursor.month, 1)).toLocaleDateString("ar-EG", { month: "long", year: "numeric", timeZone: "UTC" });
  function sessionsOn(date: string) {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const timetableWeek = weekOfDate(date, schedule?.weekAnchor ?? "2026-11-28");
    return (schedule?.sessions ?? [])
      .filter((item) => item.day === weekday && (!item.week || item.week === timetableWeek) && `${item.title} ${item.course}`.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => a.start - b.start);
  }
  function shiftMonth(step: number) {
    setMonthCursor((current) => {
      const next = new Date(Date.UTC(current.year, current.month + step, 1));
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
    });
  }

  const [scheduleNotice, setScheduleNotice] = useState("");
  useEffect(() => {
    if (!schedule || !profile) return;
    try {
      const k = `maw3ed-seen-${profile.id}`;
      const next = scheduleSnapshot(schedule.sessions);
      const raw = localStorage.getItem(k);
      if (raw) {
        const d = diffSnapshots(JSON.parse(raw), next);
        if (d.total) setScheduleNotice(`تم تحديث جدولك: ${d.added ? `${d.added} موعد جديد` : ""}${d.added && (d.changed || d.removed) ? "، " : ""}${d.changed ? `${d.changed} موعد اتغيّر` : ""}${d.changed && d.removed ? "، " : ""}${d.removed ? `${d.removed} موعد اتلغى` : ""}.`);
      } else localStorage.setItem(k, JSON.stringify(next));
    } catch { /* storage unavailable */ }
  }, [schedule, profile]);
  function dismissNotice() {
    if (schedule && profile) { try { localStorage.setItem(`maw3ed-seen-${profile.id}`, JSON.stringify(scheduleSnapshot(schedule.sessions))); } catch { /* ignore */ } }
    setScheduleNotice("");
  }
  function exportCalendar() {
    if (!schedule) return;
    const group = schedule.groups.find((item) => item.id === profile?.groupId)?.label ?? "";
    const ics = buildIcs(schedule.sessions, { anchor: schedule.weekAnchor ?? "2026-11-28", calendarName: `جدول موعد ${group}`.trim(), roomName: (id) => schedule.rooms.find((r) => r.id === id)?.name ?? id });
    downloadIcs("maw3ed-schedule.ics", ics);
  }

  async function claimCode(code: string, activeSession = session) {
    if (!activeSession) { setMessage("سجّل الدخول أولًا، ثم أدخل كود الطالب لربط الحساب."); return false; }
    const result = await campusRequest("student-claim", activeSession, { studentCode: code.trim() });
    if (!result.response.ok) { setMessage(result.data?.error ?? "تعذر ربط الكود. راجعه وحاول ثانية."); return false; }
    setProfile(result.data.user as CampusUser);
    const linkedName = String(result.data?.user?.name ?? "").trim().split(" ")[0];
    setMessage(linkedName ? `تم تفعيل حسابك يا ${linkedName} وربط مجموعتك.` : "تم تفعيل حساب الطالب وربط مجموعتك.");
    const timetable = await campusRequest("schedule-get", activeSession);
    if (timetable.response.ok) setSchedule(timetable.data as Schedule);
    return true;
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      if (mode === "register") {
        const name = fullName.trim().replace(/\s+/g, " ");
        if (password !== confirmPassword) { setMessage("كلمتا المرور غير متطابقتين."); setBusy(false); return; }
        if (name.split(" ").length < 3) { setMessage("اكتب الاسم الثلاثي كاملًا."); setBusy(false); return; }
        if (!/^\d{14}$/.test(nationalId)) { setMessage("الرقم القومي يتكون من ١٤ رقمًا."); setBusy(false); return; }
        if (!/^\d{7}$/.test(studentCode.trim())) { setMessage("كود الطالب يتكون من ٧ أرقام."); setBusy(false); return; }
        const res = await fetch(`${url}/functions/v1/campus-api`, { method: "POST", cache: "no-store", headers: { "content-type": "application/json", apikey: key }, body: JSON.stringify({ action: "student-register", fullName: name, email: email.trim(), password, nationalId, studentCode: studentCode.trim() }) });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) { setMessage(out?.error ?? "تعذر التسجيل. حاول مرة أخرى."); setBusy(false); return; }
        setNationalId(""); setPassword(""); setConfirmPassword("");
        setMode("login");
        setMessage("تم إنشاء حسابك. أرسلنا رابط تأكيد إلى بريدك، افتحه ثم سجّل الدخول هنا لتشوف جدولك. (راجع الـSpam لو مجاش)");
      } else if (mode === "forgot") {
        const sent = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/` });
        if (sent.error && /rate|seconds|limit/i.test(sent.error.message)) setMessage("استنى دقيقة وحاول مرة تانية.");
        else { setMode("login"); setMessage("لو البريد ده مسجل عندنا، هيوصله رابط لتغيير كلمة المرور خلال دقيقة. راجع الـSpam كمان."); }
      } else if (mode === "reset") {
        if (password !== confirmPassword) { setMessage("كلمتا المرور غير متطابقتين."); setBusy(false); return; }
        if (password.length < 12) { setMessage("كلمة المرور ١٢ حرفًا على الأقل."); setBusy(false); return; }
        const updated = await supabase.auth.updateUser({ password });
        if (updated.error) setMessage("تعذر تغيير كلمة المرور. الرابط ممكن يكون انتهى، اطلب رابط جديد.");
        else { setPassword(""); setConfirmPassword(""); setMode("login"); setMessage("تم تغيير كلمة المرور."); }
      } else {
        const result = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (result.error && /not confirmed/i.test(result.error.message)) { setUnconfirmed(true); setMessage("لازم تأكد بريدك الأول. افتح رابط التأكيد اللي وصلك، أو اطلب رابط جديد."); }
        else if (result.error) setMessage("تعذر الدخول. راجع البريد وكلمة المرور أو أنشئ حسابًا جديدًا.");
        else { setSession(result.data.session); setMessage(""); }
      }
    } catch { setMessage("تعذر الاتصال. تحقق من الإنترنت وحاول مرة أخرى."); }
    setBusy(false);
  }

  async function signOut() { await supabase.auth.signOut(); setProfile(null); setSchedule(null); setSession(null); setMode("login"); setMessage(""); }

  if (checking) return <main className="boot-state">جارٍ فتح بوابة الطالب…</main>;

  if (profile && schedule && mode !== "reset") return <main className="portal" dir="rtl">
    <header className="topbar"><a className="brand" href="/"><span className="brand-icon"><CalendarDays size={20}/></span><b>مَوعد</b><i>بوابة الطالب</i></a><div className="topbar-campus"><span>كلية حلوان التكنولوجية الدولية</span><strong>{profile.name}</strong></div><button className="logout" onClick={signOut}><LogOut size={16}/> خروج</button></header>
    <section className="welcome"><div><span className="eyebrow">الجدول الدراسي · {schedule.semester}</span><h1>أهلًا {profile.name.split(" ")[0]}، يومك صار أوضح.</h1><p>{schedule.departments.find((item) => item.id === profile.departmentId)?.name} <span>·</span> {schedule.groups.find((item) => item.id === profile.groupId)?.label}</p></div><div className="welcome-icon"><GraduationCap size={30}/></div></section>
    {scheduleNotice && <div className="notice-banner" role="status"><Bell size={16}/><span>{scheduleNotice}</span><button type="button" onClick={dismissNotice}>تمام</button></div>}
    <section className="schedule-panel"><div className="panel-heading"><div><span className="eyebrow">مواعيدك المعتمدة</span><h2>جدول الأسبوع</h2></div><span className="panel-actions"><button type="button" className="ics-btn" onClick={exportCalendar}><Download size={14}/> أضف للتقويم (ICS)</button><span className="class-count">{visible.length} موعد</span></span></div><div className="filters"><div className="week-toggle" role="group" aria-label="طريقة العرض"><button type="button" className={view === "week" ? "on" : ""} onClick={() => setView("week")}>أسبوع</button><button type="button" className={view === "month" ? "on" : ""} onClick={() => setView("month")}>شهر</button></div>{view === "week" && <div className="week-toggle" role="group" aria-label="الأسبوع"><button type="button" className={week === 1 ? "on" : ""} onClick={() => setWeek(1)}>الأسبوع الأول</button><button type="button" className={week === 2 ? "on" : ""} onClick={() => setWeek(2)}>الأسبوع الثاني</button></div>}<label className="search-field"><Search size={18}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث عن مادة أو كود أو قاعة"/></label><label className="day-select"><span>اليوم</span><select value={day} onChange={(e) => setDay(e.target.value)}><option value="all">كل الأسبوع</option>{dayOrder.map((i) => <option key={i} value={i}>{weekdays[i]}</option>)}</select></label></div>
      {view === "month" ? <div className="month-wrap"><div className="month-head"><button type="button" className="ics-btn" onClick={() => shiftMonth(-1)} aria-label="الشهر السابق">‹</button><b>{monthTitle}</b><button type="button" className="ics-btn" onClick={() => shiftMonth(1)} aria-label="الشهر التالي">›</button></div><div className="month-grid">{["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"].map((name) => <span className="month-weekday" key={name}>{name}</span>)}{monthCells.map((cell, index) => { if (!cell) return <div className="month-cell muted" key={`blank-${index}`} />; const items = sessionsOn(cell); return <div className={`month-cell${cell === todayKey() ? " today" : ""}`} key={cell}><span className="month-day">{Number(cell.slice(8))}</span>{items.map((item) => <div className="month-item" key={item.id}><b>{item.title}</b><span><bdi dir="ltr">{formatTime(item.start)}</bdi> · {schedule.rooms.find((room) => room.id === item.roomId)?.name ?? item.roomId}</span></div>)}</div>; })}</div></div> : visible.length ? <div className="class-list">{visible.map((item) => { const room = schedule.rooms.find((candidate) => candidate.id === item.roomId); return <article className="class-card" key={item.id}><div className="class-day"><b>{weekdays[item.day]}</b><span><Clock3 size={14}/><bdi dir="ltr">{formatTime(item.start)} – {formatTime(item.end)}</bdi></span></div><div className="class-info"><h3>{item.title}</h3><span>{item.course} <i>·</i> {item.type}{item.week ? ` · أسبوع ${item.week}` : ""}</span></div><div className="class-room"><span className="room-mark"><DoorOpen size={17}/></span><div><b>{room?.name ?? item.roomId}</b><small>{room?.building === "Online" ? "أونلاين" : `مبنى ${room?.building ?? "—"}`}</small></div></div><div className="class-teacher">{item.instructor}</div></article>; })}</div> : <div className="empty-state"><BookOpen size={25}/><b>لا توجد مواعيد منشورة لهذا الاختيار</b><span>سيظهر جدولك هنا فور اعتماد مواعيد مجموعتك.</span></div>}
    </section><footer className="portal-footer"><ShieldCheck size={15}/> يعرض هذا الحساب المواعيد المنشورة لمجموعتك فقط.</footer>
  </main>;

  const needsCode = !!session && mode !== "reset";
  const strongMode = mode === "register" || mode === "reset";
  return <main className="auth-shell" dir="rtl"><section className="auth-story"><a className="brand brand-light" href="/"><span className="brand-icon"><CalendarDays size={20}/></span><b>مَوعد</b><i>MAW3ED</i></a><div className="story-middle"><span className="eyebrow light">كلية حلوان التكنولوجية الدولية</span><h1>جدولك الدراسي،<br/><em>في جيبك.</em></h1><p>تابع محاضراتك وقاعاتك من بوابة واحدة، وابحث عن المادة أو المكان في ثواني.</p><div className="story-points"><span><CalendarDays size={17}/> جدولك حسب مجموعتك</span><span><MapPin size={17}/> القاعة والمبنى بوضوح</span><span><Search size={17}/> بحث سريع بالمادة</span></div></div><div className="story-note">معلومات تسجيلك محمية، وكلمة المرور تُدار عبر نظام مصادقة آمن.</div><div className="orb orb-a"/><div className="orb orb-b"/></section>
    <section className="auth-side"><div className="auth-card"><div className="auth-heading"><span className="heading-icon">{needsCode ? <ShieldCheck size={19}/> : mode === "register" ? <UserRound size={19}/> : <GraduationCap size={19}/>}</span><span>{needsCode ? "ربط الحساب بالجدول" : mode === "register" ? "حساب طالب جديد" : mode === "forgot" ? "استرجاع كلمة المرور" : mode === "reset" ? "كلمة مرور جديدة" : "بوابة الطالب"}</span></div><h2>{needsCode ? "أدخل كودك الدراسي" : mode === "register" ? "سجّل لأول مرة" : mode === "forgot" ? "نسيت كلمة المرور؟" : mode === "reset" ? "اختار كلمة مرور جديدة" : "أهلًا بيك"}</h2><p className="auth-lede">{needsCode ? "سجّل دخولك أولًا، ثم أدخل كود الطالب من الكشف لربط مجموعتك." : mode === "register" ? "اكتب بياناتك وكود الطالب، وبعد التسجيل يظهر لك قسمك وجدولك مباشرة." : mode === "forgot" ? "اكتب بريدك وهنبعتلك رابط لتغيير كلمة المرور." : mode === "reset" ? "اكتب كلمة المرور الجديدة (١٢ حرفًا على الأقل)." : "سجّل دخولك لمتابعة جدول مجموعتك المنشور."}</p>
      {needsCode ? <form className="form" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setMessage(""); await claimCode(studentCode); setBusy(false); }}><label htmlFor="claim-code">كود الطالب</label><input id="claim-code" inputMode="numeric" autoComplete="off" maxLength={7} required value={studentCode} onChange={(e)=>setStudentCode(e.target.value.replace(/\D/g,""))} placeholder="٧ أرقام كما في الكشف"/><p className="field-hint">أدخل الكود مرة واحدة لربط حسابك بمجموعتك. إذا لم يكتمل إعداد مسؤول النظام، احتفظ بحسابك وأعد المحاولة بعد تهيئته.</p>{message&&<p className="notice" role="status">{message}</p>}<button className="primary" disabled={busy} type="submit">{busy?"جارٍ الربط…":"ربط الحساب بالجدول"}<ArrowLeft size={17}/></button><button className="text-button" type="button" onClick={signOut}>تسجيل الخروج</button></form> : <form className="form" onSubmit={submit}>{mode === "register" && <><label htmlFor="student-name">الاسم الثلاثي</label><input id="student-name" autoComplete="name" required maxLength={120} value={fullName} onChange={(e)=>setFullName(e.target.value)} placeholder="الاسم الأول والأب والجد"/><label htmlFor="student-nid">الرقم القومي</label><input id="student-nid" inputMode="numeric" autoComplete="off" maxLength={14} required value={nationalId} onChange={(e)=>setNationalId(e.target.value.replace(/\D/g,""))} placeholder="١٤ رقمًا"/><label htmlFor="student-code">كود الطالب</label><input id="student-code" inputMode="numeric" autoComplete="off" maxLength={7} required value={studentCode} onChange={(e)=>setStudentCode(e.target.value.replace(/\D/g,""))} placeholder="٧ أرقام كما في الكشف"/><p className="field-hint">اسمك وقسمك وسكشنك مسجلين عندنا من كشف الكلية، وبيتأكدوا تلقائيًا من كود الطالب.</p></>}{mode !== "reset" && <><label htmlFor="student-email">البريد الإلكتروني (أي بريد)</label><div className="input-icon"><Mail size={16}/><input id="student-email" type="email" autoComplete="email" required value={email} onChange={(e)=>setEmail(e.target.value)} placeholder="name@example.com"/></div></>}{mode !== "forgot" && <><label htmlFor="student-password">{mode === "reset" ? "كلمة المرور الجديدة" : "كلمة المرور"} {strongMode && <small>· ١٢ حرفًا على الأقل</small>}</label><input id="student-password" type={showPw ? "text" : "password"} autoComplete={strongMode ? "new-password" : "current-password"} minLength={strongMode ? 12 : undefined} required value={password} onChange={(e)=>setPassword(e.target.value)} placeholder="اكتب كلمة المرور"/><button type="button" className="text-button" onClick={()=>setShowPw(!showPw)}>{showPw ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}</button></>}{strongMode && <><label htmlFor="student-password2">تأكيد كلمة المرور</label><input id="student-password2" type={showPw ? "text" : "password"} autoComplete="new-password" required value={confirmPassword} onChange={(e)=>setConfirmPassword(e.target.value)} placeholder="أعد كتابتها"/></>}{message&&<p className="notice" role="status">{message}</p>}{unconfirmed && mode === "login" && <button className="text-button" type="button" disabled={busy} onClick={resendConfirmation}>إعادة إرسال رابط التأكيد</button>}<button className="primary" disabled={busy} type="submit">{busy ? "لحظة واحدة…" : mode === "register" ? "إنشاء حساب الطالب" : mode === "forgot" ? "ابعتلي الرابط" : mode === "reset" ? "حفظ كلمة المرور" : "تسجيل الدخول"}<ArrowLeft size={17}/></button>{mode === "login" && <button className="text-button" type="button" onClick={()=>{setMode("forgot");setMessage("");setUnconfirmed(false);}}>نسيت كلمة المرور؟</button>}</form>}
      {!needsCode && mode !== "reset" && <div className="switch-mode">{mode === "login" ? "أول مرة تستخدم البوابة؟" : "لديك حساب بالفعل؟"}<button type="button" onClick={()=>{setMode(mode === "login" ? "register" : "login");setMessage("");setUnconfirmed(false);}}>{mode === "login" ? "سجّل بالكود" : "تسجيل الدخول"}</button></div>}
      <p className="privacy-note"><ShieldCheck size={14}/> لا تُحفظ كلمة المرور كنص مقروء.</p>
    </div><footer className="side-footer">© كلية حلوان التكنولوجية الدولية <span>مَوعد للطلاب</span></footer></section></main>;
}

