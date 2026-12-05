"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { History, FileUp, Activity, AlertTriangle, ArrowDownLeft, ArrowLeft, ArrowUpLeft, Bell, BookOpen, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock3, DoorOpen, Download, LayoutDashboard, LogOut, MapPin, Menu, GraduationCap, Plus, Search, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Users, Wrench, X, Building2 } from "lucide-react";
import { currentWeek, DEFAULT_WEEK_ANCHOR } from "@/lib/week";
import { gridHours, offsetInWindow, heightOf } from "@/lib/grid";
import { formatTime, timeOptions } from "@/lib/time";
import { findConflicts } from "@/lib/conflicts";
import { roomFitWarnings } from "@/lib/room-fit";
import { buildXlsx, downloadFile, printSheet, scheduleRows } from "@/lib/export";
import BulkEdit from "@/components/bulk-edit";
import { canEditSchedule } from "@/lib/permissions";
import type { ScheduleRole } from "@/lib/permissions";
import { resolveWindow } from "@/lib/schedule-rules";
import { buildIcs, downloadIcs } from "@/lib/ics";
import type { Department, Room, ScheduleData, Session } from "@/lib/types";
import { authClient } from "@/lib/auth-client";

const weekdays = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];


type Modal = "session" | "maintenance" | null;
const cairoDate = (offsetDays = 0) => new Date(Date.now() + offsetDays * 86400000).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const cairoWeekday = () => new Date(new Date().toLocaleString("en-US", { timeZone: "Africa/Cairo" })).getDay();
const dayOrder = [6, 0, 1, 2, 3, 4, 5];
const statusLabel = (status?: string) => status === "published" ? "منشور" : status === "approved" ? "معتمد" : status === "submitted" ? "بانتظار الاعتماد" : "مسودة";

export default function Home() {
  const router = useRouter();
  const { data: authSession, isPending: authPending } = authClient.useSession();
  const [authReady, setAuthReady] = useState(false);
  // Starts empty on purpose: showing a placeholder college timetable before the real one
// loads is how fake data leaks into screenshots and decisions.
  const [data, setData] = useState<ScheduleData>({ departments: [], rooms: [], sessions: [], groups: [], semester: "" });
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [todayIdx, setTodayIdx] = useState(-1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tableGroup, setTableGroup] = useState("all");
  const [tableWeek, setTableWeek] = useState<"all" | 1 | 2>("all");
  const [tableLimit, setTableLimit] = useState(50);
  const [activeView, setActiveView] = useState("overview");
  const [department, setDepartment] = useState("all");
  const [day, setDay] = useState(6);
  const [weekFilter, setWeekFilter] = useState<"all" | 1 | 2>("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [bigFilter, setBigFilter] = useState<"all" | 1 | 2 | 3>("all");
  const [menuOpen, setMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [todayLabel, setTodayLabel] = useState("");
  useEffect(() => { if (!bellOpen) return; const close = (event: MouseEvent) => { if (!(event.target as HTMLElement).closest(".bell-menu")) setBellOpen(false); }; document.addEventListener("click", close); return () => document.removeEventListener("click", close); }, [bellOpen]);
  useEffect(() => { if (!menuOpen) return; const close = (event: MouseEvent) => { if (!(event.target as HTMLElement).closest(".avatar-menu")) setMenuOpen(false); }; document.addEventListener("click", close); return () => document.removeEventListener("click", close); }, [menuOpen]);
  useEffect(() => { const d = cairoWeekday(); setTodayIdx(d); if (d !== 5) setDay(d); setMaintenanceDraft((m) => ({ ...m, startDate: cairoDate(), endDate: cairoDate(1) })); }, []);
  useEffect(() => { setTodayLabel(new Date().toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })); }, []);
  const [modal, setModal] = useState<Modal>(null);
  const [toast, setToast] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState({ title: "", course: "", instructor: "", lecturerId: "", courseId: "", departmentId: "ai", roomId: "A01", day: 0, week: 0 as 0 | 1 | 2, start: 9, end: 11, type: "محاضرة" as Session["type"], groupId: "ai-y1" });
  const [catalog, setCatalog] = useState<{ lecturers: { id: string; name: string }[]; courses: { id: string; code: string; title: string }[] }>({ lecturers: [], courses: [] });
  useEffect(() => { let alive = true; fetch("/api/catalog", { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).then((data) => { if (alive && data && Array.isArray(data.lecturers)) setCatalog({ lecturers: data.lecturers, courses: data.courses ?? [] }); }).catch(() => {}); return () => { alive = false; }; }, []);
  const [maintenanceDraft, setMaintenanceDraft] = useState({ roomId: "A01", startDate: "", endDate: "", reason: "" });
  const [checked, setChecked] = useState(false);
  const [storage, setStorage] = useState<"demo" | "supabase">("demo");

  const currentUser = authSession?.user as { name:string; campusRole?: string; departmentId?: string; groupId?: string; scheduleYears?: number[] } | undefined;
  const sessionWindow = resolveWindow(data);
  // The grid is drawn from the college's own window, not a fixed 9-17 list
  // (brief phase 1, item 1): appointments at 08:00 or 18:00 used to be invisible.
  const hours = gridHours(sessionWindow);
  const hourLabel = formatTime;
  const startOptions = timeOptions(sessionWindow.start, sessionWindow.end - 0.5);
  const endOptions = timeOptions(sessionWindow.start + 0.5, sessionWindow.end);

  useEffect(() => {
    if (authPending) return;
    if (!authSession) { router.replace("/login"); return; }
    if (currentUser?.campusRole === "student") { router.replace("/student"); return; }
    if (currentUser?.campusRole === "department_head") { router.replace("/approvals"); return; }
    if (currentUser?.departmentId) { setDepartment(currentUser.departmentId); setDraft((current) => ({ ...current, departmentId: currentUser.departmentId!, groupId: data.groups.find((group) => group.departmentId === currentUser.departmentId)?.id ?? current.groupId })); }
    setAuthReady(true);
  }, [authPending, authSession, currentUser?.campusRole, currentUser?.departmentId, router]);

  useEffect(() => {
    if (!authSession || !authReady) return;
    setLoadError("");
    fetch("/api/schedule").then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((remote) => {
      if (remote?.departments && remote?.rooms && remote?.sessions) {
        setData({ departments: remote.departments, rooms: remote.rooms, sessions: remote.sessions, groups: remote.groups ?? [], semester: remote.semester ?? "", window: remote.window, weekAnchor: remote.weekAnchor });
        setWeekFilter(currentWeek(remote.weekAnchor));
        setStorage("supabase"); setLoaded(true);
      } else setLoadError("استجابة غير مكتملة من الخادم.");
    }).catch(() => setLoadError("تعذر تحميل الجدول من قاعدة البيانات."));
  }, [authSession, authReady, reloadKey]);

  const rooms = data.rooms;
  const filteredSessions = useMemo(() => data.sessions.filter((item) => (department === "all" || item.departmentId === department) && (groupFilter === "all" || item.groupId === groupFilter) && (bigFilter === "all" || data.groups.find((g) => g.id === item.groupId)?.bigGroup === bigFilter) && (weekFilter === "all" || !item.week || item.week === weekFilter) && item.day === day), [data.sessions, data.groups, day, department, groupFilter, bigFilter, weekFilter]);
  type Block = Session & { sections: string[]; ids: string[] };
  const blocks = useMemo(() => {
    const map = new Map<string, Block>();
    for (const item of filteredSessions) {
      const key = [item.title, item.start, item.end, item.roomId, item.instructor, item.type, item.week ?? 0].join("|");
      const section = data.groups.find((g) => g.id === item.groupId)?.section;
      const existing = map.get(key);
      if (existing) { existing.ids.push(item.id); if (section) existing.sections.push(`م${section}`); }
      else map.set(key, { ...item, ids: [item.id], sections: section ? [`م${section}`] : [] });
    }
    return [...map.values()];
  }, [filteredSessions, data.groups]);
  const lanes = useMemo(() => {
    const sorted = [...blocks].sort((a, b) => a.start - b.start || a.end - b.end);
    const ends: number[] = []; const lane = new Map<string, number>();
    for (const item of sorted) { let i = ends.findIndex((end) => end <= item.start); if (i < 0) { i = ends.length; ends.push(0); } ends[i] = item.end; lane.set(item.id, i); }
    return { lane, count: Math.max(1, ends.length) };
  }, [blocks]);
  const scopeDept = ["schedule_coordinator", "department_officer", "schedule_creator"].includes(currentUser?.campusRole ?? "") ? currentUser?.departmentId : undefined;
  const conflictItems = useMemo(() => data.sessions.filter((session) => !scopeDept || session.departmentId === scopeDept).flatMap((session) => findConflicts(session, data.sessions.filter((other) => other.id !== session.id), rooms).map((issue) => ({ session, issue }))), [data.sessions, rooms, scopeDept]);
  const totalConflicts = scopeDept ? conflictItems.length : Math.ceil(conflictItems.length / 2);
  const availableRooms = rooms.filter((room) => room.state === "available").length;
  const dayUse = Math.min(100, Math.round((data.sessions.filter((item) => item.day === day).reduce((sum, item) => sum + (item.end - item.start), 0) / Math.max(1, rooms.length * hours.length)) * 100));

  useEffect(() => { if (!modal) return; const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setModal(null); setEditingId(null); } }; document.addEventListener("keydown", onKey); return () => document.removeEventListener("keydown", onKey); }, [modal]);

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  }

  async function toggleOnline(session: Session, online: boolean) {
    try {
      const response = await fetch("/api/session-online", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId: session.id, online }) });
      const result = await response.json();
      if (!response.ok) { notify(result.error ?? "تعذر تغيير حالة الموعد."); return; }
      setReloadKey((k) => k + 1);
      notify(online ? "الموعد بقى أونلاين لحد ما القاعة ترجع." : "الموعد رجع لقاعته.");
    } catch { notify("لم نتمكن من الاتصال بقاعدة البيانات."); }
  }

  async function saveWindow(start: number, end: number) {
    try {
      const response = await fetch("/api/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ windowStart: start, windowEnd: end }) });
      const result = await response.json();
      if (!response.ok) { notify(result.error ?? "تعذر حفظ نافذة المواعيد."); return; }
      setData((current) => ({ ...current, window: result.window ?? { start, end } }));
      notify(result.outside ? `تم الحفظ: ${start}:00-${end}:00. ${result.outside} موعدًا أصبح خارج النافذة ويحتاج مراجعة.` : `تم حفظ نافذة المواعيد ${start}:00-${end}:00.`);
    } catch { notify("لم نتمكن من الاتصال بقاعدة البيانات."); }
  }

  async function saveAnchor(value: string) {
    if (!value || !loaded) return;
    try {
      const response = await fetch("/api/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ weekAnchor: value }) });
      const result = await response.json();
      if (!response.ok) { notify(result.error ?? "تعذر حفظ التاريخ."); return; }
      setData((current) => ({ ...current, weekAnchor: value })); setWeekFilter(currentWeek(value)); setReloadKey((k) => k + 1); notify("تم حفظ بداية الأسبوع الأول.");
    } catch { notify("لم نتمكن من الاتصال بقاعدة البيانات."); }
  }

  const [bulkOpen, setBulkOpen] = useState(false);
  async function applyBulk(updates: Session[]) {
    const map = new Map(updates.map((item) => [item.id, item]));
    const next = { ...data, sessions: data.sessions.map((item) => map.get(item.id) ?? item) };
    const saved = await save(next);
    if (saved) { notify(`تم تعديل ${updates.length} موعدًا في حفظ واحد.`); setBulkOpen(false); }
  }

  async function save(next: ScheduleData) {
    if (!loaded) { notify("لم يكتمل تحميل الجدول. حدّث الصفحة قبل الحفظ."); return false; }
    // What students will see change, before anything is written (brief phase 1,
    // item 2 and item 7). The server keeps published appointments published; this
    // is the human confirmation for a change that reaches the student portal.
    const before = new Map(data.sessions.map((item) => [item.id, item]));
    const workflowFree = (item: Session) => JSON.stringify({ ...item, status: undefined, submittedBy: undefined, approvedBy: undefined, note: undefined });
    const touched = next.sessions.filter((item) => {
      const old = before.get(item.id);
      return old?.status === "published" && workflowFree(old) !== workflowFree(item);
    });
    if (touched.length) {
      const list = touched.slice(0, 4).map((item) => `• «${item.title}» — ${weekdays[item.day]} ${hourLabel(item.start)}–${hourLabel(item.end)} · ${rooms.find((room) => room.id === item.roomId)?.name ?? item.roomId}`).join("\n");
      const more = touched.length > 4 ? `\n… و${touched.length - 4} موعدًا آخر` : "";
      const ok = window.confirm(`هذا التعديل يمسّ ${touched.length} موعدًا منشورًا، وسيراه الطلاب في بوابة الطالب فور الحفظ:\n\n${list}${more}\n\nهل تريد المتابعة؟`);
      if (!ok) return false;
    }
    try {
      const response = await fetch("/api/schedule", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(next) });
      const result = await response.json();
      if (!response.ok) { notify(result.error ?? "تعذر الحفظ في قاعدة البيانات."); return false; }
      setData(next); setStorage("supabase");
      // Warnings never stop a save: the owner's rule is that a repeated class is a note, not a refusal.
      if (Array.isArray(result.warnings) && result.warnings.length) notify(`تم الحفظ مع ${result.warnings.length} تنبيه: ${result.warnings[0]}`);
      else if (Array.isArray(result.publishedEdits) && result.publishedEdits.length) notify(`تم الحفظ. ${result.publishedEdits.length} موعدًا منشورًا تغيّر، والطلاب يرونه الآن.`);
      return true;
    } catch { notify("لم نتمكن من الاتصال بقاعدة البيانات."); return false; }
  }

  function exportIcs() {
    const list = data.sessions.filter((item) => (department === "all" || item.departmentId === department) && (tableGroup === "all" || item.groupId === tableGroup) && (tableWeek === "all" || !item.week || item.week === tableWeek));
    if (!list.length) { notify("لا توجد مواعيد للتصدير."); return; }
    downloadIcs("maw3ed-schedule.ics", buildIcs(list, { anchor: data.weekAnchor ?? DEFAULT_WEEK_ANCHOR, calendarName: "جدول موعد", roomName: (id) => rooms.find((room) => room.id === id)?.name ?? id }));
    notify(`تم تصدير ${list.length} موعد. افتح الملف لإضافته إلى التقويم.`);
  }

  function suggestRoom() {
    const base = { ...draft, week: draft.week || undefined, id: editingId ?? "preview", instructor: draft.instructor, day: Number(draft.day), start: Number(draft.start), end: Number(draft.end) } as Session;
    if (base.end <= base.start) { notify("اختر وقتًا صحيحًا أولًا."); return; }
    const free = rooms.filter((room) => room.state === "available" && room.id !== "Online" && !findConflicts({ ...base, roomId: room.id }, data.sessions, rooms).some((issue) => issue.kind === "room" || issue.kind === "maintenance"));
    if (!free.length) { notify("لا توجد قاعة فاضية في هذا الوقت. جرّب وقتًا آخر."); return; }
    const pick = free.find((room) => room.id === draft.roomId) ?? free[0];
    setDraft((current) => ({ ...current, roomId: pick.id }));
    notify(`قاعات فاضية: ${free.slice(0, 5).map((room) => room.name).join("، ")}${free.length > 5 ? ` و${free.length - 5} أخرى` : ""}. اخترنا ${pick.name}.`);
  }

  function checkDraft() {
    setChecked(true);
    if (!draft.title || !draft.course || draft.end <= draft.start) return;
    const candidate: Session = { ...draft, week: draft.week || undefined, id: "preview", instructor: draft.instructor || "غير محدد", day: Number(draft.day), start: Number(draft.start), end: Number(draft.end) };
    const issues = findConflicts(candidate, data.sessions, rooms);
    if (issues.length) notify(`وجدنا ${issues.length} تعارضًا. عدّل المكان أو الوقت قبل الإضافة.`);
    else notify("الموعد متاح. يمكنك إضافة المحاضرة إلى المسودة.");
  }

  function openEdit(session: Session) {
    setDraft({ title: session.title, course: session.course, instructor: session.instructor ?? "", lecturerId: session.lecturerId ?? "", courseId: session.courseId ?? "", departmentId: session.departmentId, roomId: session.roomId, day: session.day, week: (session.week ?? 0) as 0 | 1 | 2, start: session.start, end: session.end, type: session.type, groupId: session.groupId ?? "" });
    setEditingId(session.id); setChecked(false); setModal("session");
  }
  async function removeSession(session: Session) {
    if (!window.confirm(`حذف «${session.title}» (${weekdays[session.day]} ${hourLabel(session.start)})؟`)) return;
    const saved = await save({ ...data, sessions: data.sessions.filter((item) => item.id !== session.id) });
    if (saved) notify("حُذف الموعد.");
  }
  async function addSession(event: React.FormEvent) {
    event.preventDefault();
    const existing = editingId ? data.sessions.find((item) => item.id === editingId) : undefined;
    const candidate: Session = { ...(existing ?? {}), ...draft, week: draft.week || undefined, id: existing?.id ?? `s${Date.now()}`, instructor: draft.instructor.trim() || existing?.instructor || currentUser?.name || "غير محدد", day: Number(draft.day), start: Number(draft.start), end: Number(draft.end), status: "draft" };
    const issues = findConflicts(candidate, data.sessions, rooms);
    if (!draft.title || !draft.course || candidate.end <= candidate.start || issues.length) {
      setChecked(true);
      if (issues.length) notify("لا يمكن الحفظ. راجع تعارض المكان أو حالة الصيانة.");
      return;
    }
    const sessions = existing ? data.sessions.map((item) => item.id === existing.id ? candidate : item) : [...data.sessions, candidate];
    const saved = await save({ ...data, sessions });
    if (!saved) return;
    setModal(null); setEditingId(null);
    setChecked(false);
    notify(existing ? "حُدّث الموعد وعاد إلى المسودة." : "أُضيفت المحاضرة إلى مسودة الجدول.");
  }

  async function setMaintenance(event: React.FormEvent) {
    event.preventDefault();
    const selected = rooms.find((room) => room.id === maintenanceDraft.roomId);
    if (!selected || !maintenanceDraft.reason.trim()) { notify("اكتب سبب الصيانة وحدد التاريخين."); return; }
    if (maintenanceDraft.endDate < maintenanceDraft.startDate) { notify("تاريخ النهاية قبل تاريخ البداية."); return; }
    const response = await fetch("/api/maintenance", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(maintenanceDraft) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { notify(result.error ?? "تعذر حفظ الصيانة."); return; }
    setData((current) => ({ ...current, rooms: current.rooms.map((room) => room.id === selected.id ? { ...room, state: maintenanceDraft.startDate <= cairoDate() && maintenanceDraft.endDate >= cairoDate() ? "maintenance" : "available", note: maintenanceDraft.reason, maintenance: [...(room.maintenance ?? []), result.maintenance] } : room) }));
    setModal(null);
    notify(result.affected?.length ? `تأثير الصيانة: ${result.affected.length} موعدًا مسجلًا على القاعة خلال الفترة.` : "تم تسجيل فترة الصيانة.");
  }

  async function removeMaintenance(roomId: string, recordId: string) {
    if (!window.confirm("حذف فترة الصيانة هذه؟")) return;
    const response = await fetch("/api/maintenance", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ roomId, recordId }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { notify(result.error ?? "تعذر حذف الصيانة."); return; }
    setReloadKey((k) => k + 1); notify("حُذفت فترة الصيانة.");
  }

  async function publish() {
    if (currentUser?.campusRole === "system_admin") { notify("النشر النهائي من صفحة «مراجعة ونشر الجداول»."); router.push("/admin/review"); return; }
    const years = currentUser?.scheduleYears ?? [];
    const mine = (item: Session) => item.departmentId === currentUser?.departmentId && (!years.length || years.includes(data.groups.find((group) => group.id === item.groupId)?.year ?? -1));
    const ids = data.sessions.filter((item) => mine(item) && item.status === "draft").map((item) => item.id);
    if (!ids.length) { notify("لا توجد مسودات لإرسالها للمراجعة."); return; }
    if (totalConflicts > 0) { notify(`تعذر الإرسال: أصلح ${totalConflicts} تعارضات أولًا.`); setActiveView("conflicts"); return; }
    const response = await fetch("/api/schedule", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "submit", sessionIds: ids }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { notify(result.error ?? "تعذر إرسال الجدول للمراجعة."); return; }
    setData((current) => ({ ...current, sessions: current.sessions.map((item) => ids.includes(item.id) ? { ...item, status: "submitted" } : item) }));
    notify("أُرسل جدول القسم إلى رئيس القسم للاعتماد.");
  }

  const roleLabel = currentUser?.campusRole === "system_admin" ? "مسؤول النظام" : currentUser?.campusRole === "schedule_coordinator" ? "مسؤول الجداول العام" : currentUser?.campusRole === "department_head" ? "رئيس القسم" : currentUser?.campusRole === "department_officer" ? "مسؤول جداول القسم" : currentUser?.campusRole === "schedule_creator" ? "منشئ الجدول" : "مستخدم الكلية";
  // A schedule creator only works on the years assigned to them; showing those
  // years is what makes that scope visible instead of a hidden filter.
  const scopeLabel = currentUser?.campusRole === "schedule_creator" && currentUser.scheduleYears?.length ? `الفرقة ${[...currentUser.scheduleYears].sort().join("، ")}` : "";
  const submittedCount = data.sessions.filter((x) => x.status === "submitted" && (!scopeDept || x.departmentId === scopeDept)).length;
  const draftCount = data.sessions.filter((x) => x.status === "draft" && (!scopeDept || x.departmentId === scopeDept)).length;
  // Notifications are rows written by the workflow steps, not derived counts:
  // they survive the session and record who did what and when.
  const [alerts, setAlerts] = useState<{ id: string; title: string; body: string; read: boolean; at: string }[]>([]);
  const [alertUnread, setAlertUnread] = useState(0);
  const [alertError, setAlertError] = useState("");
  useEffect(() => {
    let alive = true;
    fetch("/api/notifications", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => { if (!alive) return; if (!result) { setAlertError("تعذر تحميل الإشعارات."); return; } setAlerts(result.notifications ?? []); setAlertUnread(result.unread ?? 0); setAlertError(""); })
      .catch(() => { if (alive) setAlertError("تعذر تحميل الإشعارات."); });
    return () => { alive = false; };
  }, [currentUser?.name]);
  function openBell() {
    const next = !bellOpen;
    setBellOpen(next);
    if (!next || alertUnread === 0) return;
    setAlertUnread(0);
    setAlerts((rows) => rows.map((row) => ({ ...row, read: true })));
    fetch("/api/notifications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) }).catch(() => {});
  }
  const bellTotal = submittedCount + totalConflicts + alertUnread;
  // The admin screens are real pages, not board views, so they carry an href and
  // render as links; the rest switch the board's own view.
  const canManageOrg = currentUser?.campusRole === "system_admin" || currentUser?.campusRole === "schedule_coordinator";
  const navItems: { id: string; label: string; icon: typeof LayoutDashboard; count?: number; href?: string }[] = [
    { id: "overview", label: "نظرة عامة", icon: LayoutDashboard },
    { id: "schedule", label: "الجداول الدراسية", icon: CalendarDays },
    { id: "conflicts", label: "التعارضات", icon: ShieldCheck, count: totalConflicts },
    { id: "rooms", label: "القاعات والأماكن", icon: DoorOpen },
    ...(canManageOrg ? [
      { id: "org", label: "الأقسام والمجموعات", icon: Users, href: "/admin/org" },
      { id: "catalog", label: "المحاضرون والمقررات", icon: BookOpen, href: "/admin/catalog" },
      { id: "reports", label: "التقارير", icon: Activity, href: "/admin/reports" },
      ...(currentUser?.campusRole === "system_admin" ? [{ id: "archive", label: "أرشيف الفصول", icon: History, href: "/admin/archive" }] : []),
      ...(currentUser?.campusRole === "system_admin" ? [{ id: "buildings", label: "المباني", icon: Building2, href: "/admin/buildings" }] : []),
      ...(currentUser?.campusRole === "system_admin" ? [{ id: "delegations", label: "تفويض الاعتماد", icon: Users, href: "/admin/delegations" }] : []),
      ...(currentUser?.campusRole === "system_admin" || currentUser?.campusRole === "schedule_coordinator" ? [{ id: "calendar", label: "التقويم الأكاديمي", icon: CalendarDays, href: "/admin/calendar" }] : []),
      ...(["system_admin", "schedule_coordinator", "department_head", "department_officer"].includes(currentUser?.campusRole ?? "") ? [{ id: "security", label: "أمان الحساب", icon: ShieldCheck, href: "/admin/security" }] : []),
    ] : []),
  ];

  if (!authReady) return <main className="auth-loading">جارٍ فتح مساحة الجداول…</main>;
  if (loadError) return <main className="auth-loading" dir="rtl" role="alert"><div>{loadError}<br/><button className="button button-primary" onClick={() => setReloadKey((k) => k + 1)}>إعادة المحاولة</button></div></main>;
  if (!loaded) return <main className="auth-loading" role="status">جارٍ تحميل الجداول…</main>;

  return (
    <main className="app-shell" dir="rtl">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand"><div className="brand-mark"><CalendarDays size={19} strokeWidth={2.3} /></div><span>مَوعد</span><span className="brand-en">MAW3ED</span></div>
        {currentUser?.campusRole === "system_admin" && <div className="admin-box"><div className="side-caption" style={{marginTop:22}}>إدارة النظام</div><a className="admin-create" href="/admin/accounts"><span>＋</span> إنشاء حساب جديد</a><nav className="side-nav admin-nav"><a className="nav-item" href="/admin/accounts"><Users size={18} /><span>إدارة الحسابات</span></a><a className="nav-item" href="/admin/review"><ShieldCheck size={18} /><span>مراجعة ونشر الجداول</span></a><a className="nav-item" href="/admin/rooms"><DoorOpen size={18} /><span>إدارة القاعات</span></a><a className="nav-item" href="/admin/students"><GraduationCap size={18} /><span>الطلاب المسجلون</span></a><a className="nav-item" href="/admin/import"><FileUp size={18} /><span>استيراد CSV</span></a><a className="nav-item" href="/admin/changelog"><History size={18} /><span>سجل التعديلات</span></a></nav></div>}
        <div className="side-caption side-label">القائمة الرئيسية</div>
        <nav className="side-nav">
          {navItems.map(({ id, label, icon: Icon, count, href }) => href ? <a key={id} className="nav-item" href={href}><Icon size={18} /><span>{label}</span></a> : <button key={id} aria-current={activeView === id ? "page" : undefined} className={`nav-item ${activeView === id ? "active" : ""}`} onClick={() => { setActiveView(id); setMobileNav(false); }}><Icon size={18} /><span>{label}</span>{count ? <span className="nav-count">{count}</span> : null}</button>)}
        </nav>
        <div className="side-divider" />
        <div className="side-caption">الأقسام المشاركة <span>{data.departments.length}</span></div>
        <div className="department-list">{data.departments.map((item) => <button key={item.id} className="department-row" onClick={() => { setDepartment(department === item.id ? "all" : item.id); setActiveView("schedule"); }}><i style={{ background: item.color }} /><span>{item.name}</span><small>{data.sessions.filter((session) => session.departmentId === item.id).length}</small></button>)}</div>
        <div className="side-bottom"><button className="help-link" onClick={() => setHelpOpen(true)}><CircleHelp size={17} /><span>مركز المساعدة</span></button><div className="user-chip"><div className="avatar">{(currentUser?.name ?? "م").trim().slice(0,1).toUpperCase()}</div><div><strong>{currentUser?.name ?? "مستخدم الكلية"}</strong><span>{roleLabel}{scopeLabel ? ` · ${scopeLabel}` : ""}</span></div><button aria-label="تسجيل الخروج" onClick={() => { authClient.signOut().then(() => router.replace("/login")); }}><LogOut size={16}/></button></div></div>
      </aside>

      <section className="main-area">
        <header className="topbar"><button className="mobile-menu icon-button" onClick={() => setMobileNav(!mobileNav)} aria-label="القائمة"><Menu size={20}/></button><div className="crumb"><span>إدارة الجداول</span><ChevronLeft size={14}/><strong>{navItems.find((item) => item.id === activeView)?.label ?? "نظرة عامة"}</strong></div><div className="top-actions"><button className="semester-picker" title="عرض جداول الأسبوع الحالي" onClick={() => { setWeekFilter(currentWeek(data.weekAnchor ?? DEFAULT_WEEK_ANCHOR)); setActiveView("schedule"); notify(`الأسبوع الحالي: الأسبوع ${currentWeek(data.weekAnchor ?? DEFAULT_WEEK_ANCHOR) === 1 ? "الأول" : "الثاني"}`); }}><span className="semester-dot"/>{data.semester} · أسبوع {currentWeek(data.weekAnchor ?? DEFAULT_WEEK_ANCHOR)}</button><div className="bell-menu"><button className="icon-button notification-button" aria-label="الإشعارات" aria-expanded={bellOpen} onClick={openBell}><Bell size={18}/>{bellTotal > 0 && <i/>}</button>{bellOpen && <div className="bell-popover" role="menu"><strong>الإشعارات</strong>{alertError && <span className="bell-empty">{alertError}</span>}{alerts.slice(0, 6).map((alert) => <div className="bell-note" key={alert.id}><b>{alert.title}</b><span>{alert.body}</span></div>)}{bellTotal === 0 && alerts.length === 0 && <span className="bell-empty">لا يوجد شيء يحتاج انتباهك الآن.</span>}{submittedCount > 0 && <button role="menuitem" onClick={() => { setBellOpen(false); if (currentUser?.campusRole === "system_admin") router.push("/admin/review"); else setActiveView("schedule"); }}>{submittedCount} موعدًا بانتظار الاعتماد</button>}{totalConflicts > 0 && <button role="menuitem" onClick={() => { setBellOpen(false); setActiveView("conflicts"); }}>{totalConflicts} تعارضًا يحتاج مراجعة</button>}{draftCount > 0 && currentUser?.campusRole === "schedule_coordinator" && <button role="menuitem" onClick={() => { setBellOpen(false); publish(); }}>{draftCount} مسودة جاهزة للإرسال للمراجعة</button>}</div>}</div><div className="avatar-menu"><button className="top-avatar" aria-label="الحساب" aria-expanded={menuOpen} onClick={()=>setMenuOpen(!menuOpen)}>{(currentUser?.name ?? "م").trim().slice(0,1).toUpperCase()}</button>{menuOpen&&<div className="avatar-popover" role="menu"><strong>{currentUser?.name ?? "مستخدم الكلية"}</strong><span>{roleLabel}</span><button role="menuitem" onClick={()=>{authClient.signOut().then(()=>router.replace("/login"))}}><LogOut size={15}/> تسجيل الخروج</button></div>}</div></div></header>

        <div className="page-content">
          <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> {todayLabel} <span className="eyebrow-sep">/</span> الفصل الدراسي الأول</div><h1>{activeView === "overview" ? "كل الجداول، في مكان واحد." : activeView === "schedule" ? "الجداول الدراسية" : activeView === "conflicts" ? "مركز التعارضات" : activeView === "rooms" ? "القاعات والأماكن" : "نظرة عامة"}</h1><p>{activeView === "overview" ? "تابع توزيع القاعات واعتمد الجداول بثقة، قبل ما تبدأ المحاضرات." : "نسخة موحدة يتابعها منسقو الأقسام."}</p></div><div className="heading-actions"><button className="button button-secondary" onClick={() => { const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }); const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "maw3ed-schedule.json"; link.click(); URL.revokeObjectURL(link.href); }}><Download size={16}/> تصدير الجدول</button><button className="button button-secondary" onClick={()=>{const sheet=scheduleRows(data);downloadFile(buildXlsx(sheet),`maw3ed-schedule-${data.semester||"export"}.xlsx`,"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");}}><Download size={16}/> Excel</button><button className="button button-secondary" onClick={()=>{if(!printSheet(scheduleRows(data),`جدول ${data.semester||""}`))notify("تعذر فتح نافذة الطباعة؛ اسمح بالنوافذ المنبثقة للموقع.");}}><Download size={16}/> PDF</button><button className="button button-secondary" onClick={publish}><Check size={16}/> إرسال للاعتماد</button><button className="button button-primary" onClick={() => { setEditingId(null); setChecked(false); setModal("session"); }}><Plus size={17}/> إضافة موعد</button><button className="button button-secondary" onClick={()=>setBulkOpen(true)}><SlidersHorizontal size={16}/> تعديل جماعي</button></div></div>

          {activeView === "overview" && <>
            <div className="summary-grid">
              <div role="button" tabIndex={0} onKeyDown={(e)=>{if(e.key==="Enter")setActiveView("schedule")}} onClick={()=>setActiveView("schedule")} className="summary-card summary-link"><div className="summary-top"><span>إجمالي المحاضرات</span><span className="summary-icon purple"><BookOpen size={18}/></span></div><div className="summary-number">{data.sessions.length}<small>موعد</small></div><div className="summary-foot"><span>الأسبوع الأول والثاني</span></div></div>
              <div role="button" tabIndex={0} onKeyDown={(e)=>{if(e.key==="Enter")setActiveView("conflicts")}} onClick={()=>setActiveView("conflicts")} className={`summary-card summary-link ${totalConflicts ? "summary-warn" : ""}`}><div className="summary-top"><span>تعارضات القاعات</span><span className={`summary-icon ${totalConflicts ? "orange" : "green"}`}><AlertTriangle size={18}/></span></div><div className="summary-number">{totalConflicts}<small>تعارض</small></div><div className="summary-foot"><span className={totalConflicts ? "status-warn" : "status-ok"}><i/> {totalConflicts ? "تحتاج إلى مراجعة" : "كل شيء منظم"}</span><button className="text-link" onClick={() => setActiveView("conflicts")}>عرض التفاصيل <ArrowLeft size={14}/></button></div></div>
              <div role="button" tabIndex={0} onKeyDown={(e)=>{if(e.key==="Enter")setActiveView("rooms")}} onClick={()=>setActiveView("rooms")} className="summary-card summary-link"><div className="summary-top"><span>القاعات المتاحة</span><span className="summary-icon teal"><DoorOpen size={18}/></span></div><div className="summary-number">{availableRooms}<small>من {rooms.length} قاعة</small></div><div className="summary-foot"><span className="status-maint"><Wrench size={13}/> {rooms.length - availableRooms} تحت الصيانة</span><div className="progress-line"><i style={{width:`${Math.round(availableRooms/rooms.length*100)}%`}}/></div></div></div>
              <div role="button" tabIndex={0} onKeyDown={(e)=>{if(e.key==="Enter")setActiveView("schedule")}} onClick={()=>setActiveView("schedule")} className="summary-card summary-link"><div className="summary-top"><span>الأقسام المشاركة</span><span className="summary-icon blue"><LayoutDashboard size={18}/></span></div><div className="summary-number">{data.departments.length}<small>أقسام</small></div><div className="summary-foot"><div className="avatar-stack">{data.departments.slice(0,5).map((d)=><span key={d.id} style={{background:d.color}}>{d.short.slice(0,1)}</span>)}{data.departments.length>5&&<b>+{data.departments.length-5}</b>}</div><span>على نسخة موحدة</span></div></div>
            </div>

            <div className="content-grid"><section className="panel timetable-panel"><div className="panel-header"><div><div className="panel-overline">الأسبوع الحالي</div><h2>نظرة سريعة على الجدول</h2></div><div className="panel-tools"><button className="filter-button" onClick={() => setFilterOpen(!filterOpen)}><SlidersHorizontal size={15}/>{department === "all" ? "كل الأقسام" : data.departments.find((d)=>d.id===department)?.short}<ChevronDown size={14}/></button>{filterOpen && <div className="filter-menu">{[{id:"all",name:"كل الأقسام"},...data.departments].map((d)=><button key={d.id} onClick={()=>{setDepartment(d.id);setFilterOpen(false)}}>{d.name}</button>)}</div>}<button className="view-all" onClick={()=>setActiveView("schedule")}>عرض الجدول كاملًا <ArrowLeft size={14}/></button></div></div><div className="timetable-filters"><div className="week-switch" role="group" aria-label="الأسبوع">{([["all","كل الأسابيع"],[1,"الأسبوع الأول"],[2,"الأسبوع الثاني"]] as const).map(([value,label])=><button key={String(value)} type="button" className={weekFilter===value?"selected":""} onClick={()=>setWeekFilter(value)}>{label}</button>)}</div>{currentUser?.campusRole==="system_admin"&&<><label className="group-pick"><span>بداية الأسبوع الأول (حاليًا: الأسبوع {currentWeek(data.weekAnchor)})</span><input type="date" value={data.weekAnchor??DEFAULT_WEEK_ANCHOR} onChange={(e)=>saveAnchor(e.target.value)}/></label><label className="group-pick"><span>بداية اليوم الدراسي</span><select value={String(sessionWindow.start)} onChange={(e)=>saveWindow(Number(e.target.value), sessionWindow.end)}>{[6,7,8,9,10,11,12].map((h)=><option key={h} value={h}>{h}:00</option>)}</select></label><label className="group-pick"><span>نهاية اليوم الدراسي</span><select value={String(sessionWindow.end)} onChange={(e)=>saveWindow(sessionWindow.start, Number(e.target.value))}>{[14,15,16,17,18,19,20,21,22,23,24].map((h)=><option key={h} value={h}>{h}:00</option>)}</select></label></>}<label className="group-pick"><span>المجموعة الكبيرة</span><select value={String(bigFilter)} onChange={(e)=>{setBigFilter(e.target.value==="all"?"all":Number(e.target.value) as 1|2|3);setGroupFilter("all");}}><option value="all">الكل</option>{[1,2,3].map((n)=><option key={n} value={n}>المجموعة الكبيرة {n}</option>)}</select></label><label className="group-pick"><span>السكشن</span><select value={groupFilter} onChange={(e)=>setGroupFilter(e.target.value)}><option value="all">كل المجموعات</option>{data.groups.filter((g)=>(department==="all"||g.departmentId===department)&&(bigFilter==="all"||g.bigGroup===bigFilter)).map((g)=><option key={g.id} value={g.id}>{data.departments.find((d)=>d.id===g.departmentId)?.short} · {g.label}</option>)}</select></label></div><div className="weekday-tabs">{weekdays.map((name,index)=><button key={name} aria-pressed={day===index} className={day===index?"selected":""} onClick={()=>setDay(index)}><span>{name}</span><small>{data.sessions.filter((session)=>session.day===index && (department==="all"||session.departmentId===department)).length} محاضرة</small></button>)}</div><div className="timetable"><div className="time-column"><span className="time-head">الوقت</span>{hours.map((hour)=><div className="time-cell" key={hour}>{hourLabel(hour)}</div>)}</div><div className="schedule-column"><div className="schedule-head"><span>{weekdays[day]}</span>{day===todayIdx&&<span className="today-tag">اليوم</span>}</div><div className="schedule-canvas" style={{minWidth:`${Math.max(100,lanes.count*120)}px`}}>{hours.map((hour)=><div className="grid-hour" key={hour}/>)}{blocks.map((session)=>{const dep=data.departments.find((item)=>item.id===session.departmentId);const room=rooms.find((item)=>item.id===session.roomId);const top=offsetInWindow(session.start, sessionWindow);const height=heightOf(session.start, session.end)-6;const secLabel=session.sections.length>3?`${session.sections.length} سكاشن`:session.sections.join("،");return <div className="session-block" key={session.id} title={`${session.title} · ${session.instructor} · ${session.sections.join("، ")}`} style={{top:`${top+4}px`,height:`${height}px`,right:`${(lanes.lane.get(session.id)??0)*100/lanes.count}%`,width:`calc(${100/lanes.count}% - 4px)`,left:"auto",overflow:"hidden",borderRightColor:dep?.color,background:`${dep?.color}12`,color:dep?.color}}><strong>{session.title}</strong><span>{secLabel?`${secLabel} · `:""}{session.type}{session.week?` · أ${session.week}`:""}</span><small><MapPin size={12}/>{room?.name}</small></div>})}{blocks.length===0&&<div className="empty-day">لا توجد محاضرات لهذا القسم اليوم</div>}</div></div></div><div className="timetable-footer"><span><i className="legend-dot"/> استخدام القاعات اليوم</span><div className="utilization"><div className="util-track"><i style={{width:`${dayUse}%`}}/></div><b>{dayUse}%</b></div></div></section>

            <aside className="right-stack"><section className={`panel alert-panel ${totalConflicts?"has-alert":""}`}><div className="alert-heading"><div className="alert-icon"><AlertTriangle size={18}/></div><span className="alert-kicker">تحتاج انتباهك</span><span className="alert-count">{totalConflicts}</span></div><h2>{totalConflicts ? `${totalConflicts} تعارض${totalConflicts>1?"ات":""} في الجدول` : "الجدول خالٍ من التعارضات"}</h2><p>{totalConflicts ? "هناك مواعيد تستخدم المكان نفسه في الوقت نفسه. راجعها قبل نشر الجدول." : "كل المواعيد تستخدم أماكن متاحة."}</p>{totalConflicts>0&&conflictItems[0]&&<div className="alert-item"><span className="alert-item-mark">!</span><div><strong>{conflictItems[0].session.title}</strong><span>{weekdays[conflictItems[0].session.day]} {hourLabel(conflictItems[0].session.start)} · {conflictItems[0].issue.kind==="room"?"قاعة":conflictItems[0].issue.kind==="instructor"?"محاضر":conflictItems[0].issue.kind==="group"?"مجموعة":"صيانة"}</span></div><button aria-label="عرض" onClick={()=>setActiveView("conflicts")}><ArrowLeft size={15}/></button></div>}<button className="alert-cta" onClick={()=>setActiveView("conflicts")}>{totalConflicts?"مراجعة التعارضات":"عرض تقرير الجدول"}<ArrowLeft size={15}/></button></section>
              <section className="panel maintenance-panel"><div className="panel-header compact"><div><div className="panel-overline">حالة الأماكن</div><h2>صيانة القاعات</h2></div><button className="small-icon-button" onClick={()=>setModal("maintenance")} aria-label="إدارة الصيانة"><Plus size={17}/></button></div><div className="maintenance-list">{rooms.filter((room)=>room.state==="maintenance").map((room)=><div className="maintenance-item" key={room.id}><div className="maintenance-symbol"><Wrench size={15}/></div><div className="maintenance-copy"><strong>{room.name}</strong><span>{room.note}</span></div><span className="maintenance-status">صيانة</span></div>)}{rooms.every((room)=>room.state!=="maintenance")&&<div className="empty-maintenance">كل القاعات جاهزة للاستخدام <CheckCircle2 size={16}/></div>}</div><button className="panel-link" onClick={()=>setActiveView("rooms")}>كل القاعات <ArrowLeft size={14}/></button></section></aside></div>

            <section className="panel departments-panel"><div className="panel-header compact"><div><div className="panel-overline">نشاط الأقسام</div><h2>ملخص المشاركة</h2></div><button className="view-all" onClick={()=>setActiveView("schedule")}>كل الجداول <ArrowLeft size={14}/></button></div><div className="department-metrics">{data.departments.map((item)=>{const count=data.sessions.filter((s)=>s.departmentId===item.id).length;return <button className="department-metric" key={item.id} onClick={()=>{setDepartment(item.id);setActiveView("schedule")}}><span className="dept-initial" style={{color:item.color,background:`${item.color}18`}}>{item.short.slice(0,1)}</span><span className="dept-detail"><strong>{item.name}</strong><small>{count} مواعيد مسجلة</small></span><span className="dept-bar"><i style={{width:`${Math.max(count*12,12)}%`,background:item.color}}/></span><span className="dept-total">{count}</span><ChevronLeft size={15}/></button>})}</div></section>
          </>}

          {activeView === "schedule" && <section className="panel full-panel"><div className="panel-header"><div><div className="panel-overline">عرض موحد</div><h2>{department==="all"?"كل جداول الأقسام":data.departments.find((d)=>d.id===department)?.name}</h2></div><div className="panel-tools"><label className="search-box"><Search size={15}/><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="ابحث عن محاضرة أو قاعة"/></label><button className="filter-button" onClick={()=>setDepartment("all")}><SlidersHorizontal size={15}/> {department==="all"?"كل الأقسام":"إظهار الكل"}</button><button className="filter-button" onClick={exportIcs} title="تصدير المواعيد المعروضة إلى تقويم"><Download size={15}/> تصدير ICS</button></div></div><div className="timetable-filters"><label className="group-pick"><span>السكشن</span><select value={tableGroup} onChange={(e)=>{setTableGroup(e.target.value);setTableLimit(50);}}><option value="all">كل المجموعات</option>{data.groups.filter((g)=>department==="all"||g.departmentId===department).map((g)=><option key={g.id} value={g.id}>{g.label}</option>)}</select></label><label className="group-pick"><span>الأسبوع</span><select value={String(tableWeek)} onChange={(e)=>{setTableWeek(e.target.value==="all"?"all":Number(e.target.value) as 1|2);setTableLimit(50);}}><option value="all">الكل</option><option value="1">الأسبوع الأول</option><option value="2">الأسبوع الثاني</option></select></label></div>{(()=>{const canEdit=(s:Session)=>canEditSchedule({role:(currentUser?.campusRole ?? "student") as ScheduleRole,sameDepartment:s.departmentId===currentUser?.departmentId,coversYear:!(currentUser?.scheduleYears?.length)||(currentUser?.scheduleYears??[]).includes(data.groups.find((g)=>g.id===s.groupId)?.year??-1)}).allowed;const all=data.sessions.filter((s)=>(department==="all"||s.departmentId===department)&&(tableGroup==="all"||s.groupId===tableGroup)&&(tableWeek==="all"||!s.week||s.week===tableWeek)&&`${s.title} ${s.course} ${rooms.find((r)=>r.id===s.roomId)?.name}`.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>dayOrder.indexOf(a.day)-dayOrder.indexOf(b.day)||a.start-b.start);return <><div className="schedule-table-wrap"><table className="schedule-table"><thead><tr><th>الموعد</th><th>الأسبوع</th><th>المجموعة</th><th>المقرر</th><th>القسم</th><th>النوع</th><th>القاعة</th><th>المحاضر</th><th>حالة الاعتماد</th><th>إجراءات</th></tr></thead><tbody>{all.slice(0,tableLimit).map((s)=><tr key={s.id}><td><strong>{weekdays[s.day]}</strong><small dir="ltr" style={{display:"inline-block"}}>{hourLabel(s.start)} – {hourLabel(s.end)}</small></td><td>{s.week?`أسبوع ${s.week}`:"كل أسبوع"}</td><td>{data.groups.find((g)=>g.id===s.groupId)?.label??"-"}</td><td><strong>{s.title}</strong>{s.course!==s.title&&<small>{s.course}</small>}</td><td><span className="dept-table"><i style={{background:data.departments.find((d)=>d.id===s.departmentId)?.color}}/>{data.departments.find((d)=>d.id===s.departmentId)?.name}</span></td><td>{s.type}</td><td>{s.online?<span className="room-table"><MapPin size={14}/>أونلاين</span>:<span className="room-table"><MapPin size={14}/>{rooms.find((r)=>r.id===s.roomId)?.name}</span>}</td><td>{s.instructor}</td><td><span className={`approval-chip approval-${s.status??"draft"}`}>{statusLabel(s.status)}</span>{s.note&&<small>{s.note}</small>}</td><td>{canEdit(s)&&<span className="row-actions">{currentUser?.campusRole==="system_admin"&&s.online&&<button type="button" onClick={()=>toggleOnline(s,false)}>إرجاعها للقاعة</button>}<button type="button" onClick={()=>openEdit(s)}>تعديل</button><button type="button" onClick={()=>removeSession(s)}>حذف</button></span>}</td></tr>)}{all.length===0&&<tr><td colSpan={10} className="students-empty">لا توجد مواعيد مطابقة.</td></tr>}</tbody></table></div><p className="table-more">{`عرض ${Math.min(tableLimit,all.length)} من ${all.length}`}{all.length>tableLimit&&<button type="button" onClick={()=>setTableLimit(tableLimit+100)}>عرض المزيد</button>}</p></>})()}</section>}

          {activeView === "conflicts" && <section className="panel full-panel"><div className="panel-header"><div><div className="panel-overline">فحص تلقائي قبل النشر</div><h2>{totalConflicts?`${totalConflicts} تعارضات تحتاج حلًا`:"لا توجد تعارضات"}</h2></div><span className={`schedule-status ${totalConflicts?"status-review":"status-ready"}`}><i/>{totalConflicts?"مسودة للمراجعة":"جاهز للنشر"}</span></div>{totalConflicts===0?<div className="all-clear"><div><CheckCircle2 size={25}/></div><h3>كل المواعيد متوافقة</h3><p>فحصنا جميع أيام الأسبوع وتأكدنا من توفر القاعات قبل النشر.</p><button className="button button-primary" onClick={publish}><Check size={16}/> {currentUser?.campusRole==="system_admin"?"إلى صفحة النشر":"إرسال للاعتماد"}</button></div>:<div className="conflict-list">{conflictItems.map(({session,issue},index)=>{const other=issue.session;const groupLabel=(x?:Session)=>data.groups.find((g)=>g.id===x?.groupId)?.label??"";const title=issue.kind==="maintenance"?"قاعة غير متاحة":issue.kind==="instructor"?`تعارض محاضر: ${session.instructor}`:issue.kind==="group"?"تعارض مجموعة":`تداخل في ${rooms.find((r)=>r.id===session.roomId)?.name}`;return <div className="conflict-row" key={`${session.id}-${index}`}><div className="conflict-symbol"><AlertTriangle size={18}/></div><div className="conflict-main"><strong>{title}</strong><p>{session.title} · {groupLabel(session)} · {data.departments.find((d)=>d.id===session.departmentId)?.name} · {weekdays[session.day]} {hourLabel(session.start)}–{hourLabel(session.end)}{session.week?` · أسبوع ${session.week}`:""}</p>{other&&<small>يتعارض مع: {other.title} · {groupLabel(other)} · {data.rooms.find((r)=>r.id===other.roomId)?.name}</small>}<small>{issue.message}</small></div>{(currentUser?.campusRole==="system_admin"||session.departmentId===currentUser?.departmentId)&&<button className="button button-secondary" onClick={()=>openEdit(session)}>تعديل الموعد</button>}{currentUser?.campusRole==="system_admin"&&issue.kind==="maintenance"&&<button className="button button-primary" onClick={()=>toggleOnline(session,true)}>تحويلها أونلاين</button>}</div>})}</div>}</section>}

          {activeView === "rooms" && <section className="panel full-panel"><div className="panel-header"><div><div className="panel-overline">المباني والقاعات</div><h2>إدارة الأماكن</h2></div><button className="button button-secondary" onClick={()=>setModal("maintenance")}><Wrench size={15}/> تحديث حالة الصيانة</button></div><div className="room-grid">{rooms.map((room)=><div className={`room-card ${room.state==="maintenance"?"room-offline":""}`} key={room.id}><div className="room-card-top"><div className="room-symbol"><DoorOpen size={19}/></div><span className={room.state==="maintenance"?"maintenance-status":"room-open"}>{room.state==="maintenance"?"تحت الصيانة":"متاحة"}</span></div><h3>{room.name}</h3><p>{room.building==="Online"?"أونلاين":`مبنى ${room.building}`}</p><div className="room-card-foot"><span><Activity size={14}/> {room.capacity ? `سعة ${room.capacity} طالب` : "السعة غير محددة"}</span><button onClick={()=>{setMaintenanceDraft({roomId:room.id,startDate:cairoDate(),endDate:cairoDate(1),reason:room.note??""});setModal("maintenance")}}>إضافة فترة صيانة</button></div>{room.maintenance?.map((entry)=><div className="room-note" key={entry.id}><Wrench size={13}/>{entry.reason} · {entry.startDate}–{entry.endDate} · سجلها {entry.recordedBy} <button type="button" className="note-delete" onClick={()=>removeMaintenance(room.id,entry.id)}>حذف</button></div>)}{room.note&&!room.maintenance?.length&&<div className="room-note">{room.note}</div>}</div>)}</div></section>}

          <footer className="page-footer"><span>مَوعد للمنسقين <b>·</b> نسخة مشتركة لحسابات الكلية</span></footer>
        </div>
      </section>

      {mobileNav&&<button className="nav-scrim" aria-label="إغلاق القائمة" onClick={()=>setMobileNav(false)}/>}
      {bulkOpen&&<BulkEdit sessions={data.sessions} rooms={rooms} departments={data.departments} onClose={()=>setBulkOpen(false)} onApply={applyBulk}/>}
      {modal&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-top"><div><div className="panel-overline">{modal==="session"?"موعد جديد":"تحديث حالة المكان"}</div><h2 id="modal-title">{modal==="session"?(editingId?"تعديل الموعد":"إضافة إلى الجدول"):"إدارة صيانة القاعات"}</h2></div><button className="small-icon-button" onClick={()=>{setModal(null);setEditingId(null);}} aria-label="إغلاق"><X size={18}/></button></div>{modal==="session"?<form className="modal-form" onSubmit={addSession}>{catalog.lecturers.length>0&&<label>ربط بمحاضر مسجّل<select value={draft.lecturerId} onChange={(e)=>{const pick=catalog.lecturers.find((item)=>item.id===e.target.value);setDraft({...draft,lecturerId:e.target.value,...(pick?{instructor:pick.name}:{})});}}><option value="">بدون ربط</option>{catalog.lecturers.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}{catalog.courses.length>0&&<label>ربط بمقرر مسجّل<select value={draft.courseId} onChange={(e)=>{const pick=catalog.courses.find((item)=>item.id===e.target.value);setDraft({...draft,courseId:e.target.value,...(pick?{title:pick.title,course:pick.code}:{})});}}><option value="">بدون ربط</option>{catalog.courses.map((item)=><option key={item.id} value={item.id}>{item.code} · {item.title}</option>)}</select></label>}<label>المحاضر<input value={draft.instructor} onChange={(e)=>setDraft({...draft,instructor:e.target.value})} placeholder="اسم المحاضر" maxLength={120}/></label><label>اسم المقرر<input autoFocus value={draft.title} onChange={(e)=>setDraft({...draft,title:e.target.value})} placeholder="مثال: قواعد البيانات" required/></label><div className="form-row"><label>كود المقرر<input value={draft.course} onChange={(e)=>setDraft({...draft,course:e.target.value})} placeholder="CS 204" required/></label><label>القسم<select value={draft.departmentId} onChange={(e)=>setDraft({...draft,departmentId:e.target.value,groupId:data.groups.find((g)=>g.departmentId===e.target.value)?.id??""})}>{data.departments.map((d)=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label></div><div className="form-row"><label>اليوم<select value={draft.day} onChange={(e)=>setDraft({...draft,day:Number(e.target.value)})}>{weekdays.map((w,i)=><option key={w} value={i}>{w}</option>)}</select></label><label>نوع المحاضرة<select value={draft.type} onChange={(e)=>setDraft({...draft,type:e.target.value as Session["type"]})}><option>محاضرة</option><option>سكشن</option><option>معمل</option></select></label></div><label>الأسبوع<select value={draft.week} onChange={(e)=>setDraft({...draft,week:Number(e.target.value) as 0|1|2})}><option value={0}>كل أسبوع</option><option value={1}>الأسبوع الأول</option><option value={2}>الأسبوع الثاني</option></select></label><div className="form-row"><label>من الساعة<select value={draft.start} onChange={(e)=>setDraft({...draft,start:Number(e.target.value)})}>{startOptions.map((h)=><option key={h} value={h}>{hourLabel(h)}</option>)}</select></label><label>إلى الساعة<select value={draft.end} onChange={(e)=>setDraft({...draft,end:Number(e.target.value)})}>{endOptions.map((h)=><option key={h} value={h}>{hourLabel(h)}</option>)}</select></label></div><label>المجموعة الدراسية<select value={draft.groupId} onChange={(e)=>setDraft({...draft,groupId:e.target.value})}>{data.groups.filter((group)=>group.departmentId===draft.departmentId).map((group)=><option key={group.id} value={group.id}>{group.label}</option>)}</select></label><label>القاعة<select value={draft.roomId} onChange={(e)=>setDraft({...draft,roomId:e.target.value})}>{rooms.map((room)=><option key={room.id} value={room.id}>{room.name}{room.kind?` · ${room.kind}`:""} {room.state==="maintenance"?"· تحت الصيانة":""}</option>)}</select></label><button type="button" className="button button-secondary" onClick={suggestRoom}><Sparkles size={15}/> اقترح قاعة فاضية</button>{checked&&findConflicts({...draft,week:draft.week||undefined,id:"preview",instructor:"",day:Number(draft.day),start:Number(draft.start),end:Number(draft.end)},data.sessions,rooms).map((item,i)=><div className="form-error" key={i}><AlertTriangle size={15}/>{item.message}</div>)}{roomFitWarnings({type:draft.type,roomId:draft.roomId},rooms.find((room)=>room.id===draft.roomId)).map((item,i)=><div className="form-warning" key={`fit-${i}`}><AlertTriangle size={15}/>{item.message}</div>)}<div className="modal-actions"><button type="button" className="button button-secondary" onClick={checkDraft}><ShieldCheck size={16}/> فحص التوفر</button><button type="submit" className="button button-primary"><Plus size={16}/> {editingId?"حفظ التعديل":"إضافة الموعد"}</button></div></form>:<form className="modal-form" onSubmit={setMaintenance}><p className="modal-hint">تظهر حالة الصيانة مباشرة لكل المنسقين وتمنع حجز القاعة أثناء فترة الإصلاح.</p><label>اختر القاعة<select value={maintenanceDraft.roomId} onChange={(e)=>setMaintenanceDraft({...maintenanceDraft,roomId:e.target.value})}>{rooms.map((room)=><option key={room.id} value={room.id}>{room.name} · {room.state==="maintenance"?"تحت الصيانة":"متاحة"}</option>)}</select></label><div className="form-row"><label>من تاريخ<input type="date" value={maintenanceDraft.startDate} onChange={(e)=>setMaintenanceDraft({...maintenanceDraft,startDate:e.target.value})} required/></label><label>إلى تاريخ<input type="date" value={maintenanceDraft.endDate} onChange={(e)=>setMaintenanceDraft({...maintenanceDraft,endDate:e.target.value})} required/></label></div><label>سبب الصيانة<input value={maintenanceDraft.reason} onChange={(e)=>setMaintenanceDraft({...maintenanceDraft,reason:e.target.value})} placeholder="مثال: صيانة التكييف" required/></label><div className="maintenance-info"><Wrench size={17}/><span>سيُحفظ السبب والتاريخان واسم المسجل في سجل الصيانة المشترك.</span></div><div className="modal-actions"><button type="button" className="button button-secondary" onClick={()=>setModal(null)}>إلغاء</button><button type="submit" className="button button-primary"><Check size={16}/> حفظ الحالة</button></div></form>}</section></div>}
      {helpOpen&&<div className="modal-backdrop" onClick={()=>setHelpOpen(false)}><section className="modal help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={(e)=>e.stopPropagation()}><div className="modal-top"><div><div className="panel-overline">{roleLabel}</div><h2 id="help-title">مركز المساعدة</h2></div><button className="small-icon-button" onClick={()=>setHelpOpen(false)} aria-label="إغلاق"><X size={18}/></button></div><div className="help-body">
        <h3>إزاي بتستخدم النظام</h3>
        {currentUser?.campusRole==="system_admin"&&<ul><li>من «إدارة الحسابات» تنشئ حسابات رئيس القسم ومنسق الجدول والطلاب.</li><li>من «مراجعة ونشر الجداول» تنشر الجدول بعد اعتماد رئيس القسم، والطالب يشوفه بعدها.</li><li>«إدارة القاعات» للصيانة، و«استيراد CSV» لرفع جداول جاهزة، و«سجل التعديلات» يوريك مين غيّر إيه.</li></ul>}
        {currentUser?.campusRole==="schedule_coordinator"&&<ul><li>أضف مواعيد قسمك بزر «إضافة موعد»، وزر «اقترح قاعة فاضية» يختار لك قاعة مناسبة.</li><li>أصلح أي تعارض من صفحة «التعارضات»، بعدها اضغط «إرسال للاعتماد» ليراجعها رئيس القسم.</li><li>«تصدير ICS» يحمّل المواعيد المعروضة لتقويم الموبايل.</li></ul>}
        {currentUser?.campusRole!=="system_admin"&&currentUser?.campusRole!=="schedule_coordinator"&&<ul><li>تابع الجداول والتعارضات من القائمة الرئيسية.</li></ul>}
        <h3>كشف التعارض</h3><p>النظام يمنع حجز قاعة مرتين، وقاعة في صيانة، ودكتور أو مجموعة عندها موعدين في نفس الوقت.</p>
        <h3>مشكلة؟</h3><p>{currentUser?.campusRole==="system_admin"?"تقدر تراجع «سجل التعديلات» أو تتواصل مع فريق المشروع.":"تواصل مع مسؤول النظام في الكلية."}</p>
      </div></section></div>}
      {toast&&<div className="toast" role="status" aria-live="polite"><CheckCircle2 size={17}/>{toast}<button onClick={()=>setToast("")} aria-label="إغلاق"><X size={14}/></button></div>}
    </main>
  );
}
