"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileText, KeyRound, Pencil, Plus, Power, ShieldCheck, Trash2, Users, X } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { maskNationalId } from "@/lib/mask";
import "../../login/login.css";
import "./students.css";

type Student = { id: string; name: string; email: string; nationalId?: string; hasNationalId?: boolean; nationalIdLast4?: string | null; studentCode: string; departmentId?: string; department: string; groupId?: string; year: number | null; section: number | null; bigGroup: number | null; active: boolean; registeredAt: string };
type DepartmentOption = { id: string; name: string };
type GroupOption = { id: string; departmentId: string; year: number; section: number; bigGroup: number | null; label: string };
type Lookup = { found: boolean; claimed?: boolean; name?: string; departmentId?: string; department?: string; groupId?: string; label?: string; year?: number | null; section?: number | null; bigGroup?: number | null; rosterStatus?: string | null; error?: string };

const yearNames: Record<number, string> = { 1: "الأولى", 2: "الثانية", 3: "الثالثة", 4: "الرابعة" };
const pageSizes = [25, 50, 100, 0];
const emptyAdd = { code: "", name: "", email: "", password: "", departmentId: "", groupId: "" };

export default function StudentsAdminPage() {
  const router = useRouter(); const { data: session, isPending } = authClient.useSession();
  const user = session?.user as { campusRole?: string } | undefined;
  const [students, setStudents] = useState<Student[] | null>(null);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState(""); const [yearFilter, setYearFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState(""); const [bigFilter, setBigFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(25); const [printAll, setPrintAll] = useState(false);
  const [total, setTotal] = useState(0); const [printRows, setPrintRows] = useState<Student[]>([]);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [addOpen, setAddOpen] = useState(false); const [addForm, setAddForm] = useState(emptyAdd); const [lookup, setLookup] = useState<Lookup | null>(null);
  const [editTarget, setEditTarget] = useState<Student | null>(null); const [editForm, setEditForm] = useState({ name: "", email: "", studentCode: "", departmentId: "", groupId: "" });
  const [pwTarget, setPwTarget] = useState<Student | null>(null); const [pwValue, setPwValue] = useState("");
  const [delTarget, setDelTarget] = useState<Student | null>(null); const [delTyped, setDelTyped] = useState("");
  const [busy, setBusy] = useState(false); const [formError, setFormError] = useState("");

  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (user?.campusRole !== "system_admin") router.replace("/"); }, [isPending, router, session, user?.campusRole]);

  // The filters and the page are the server's job: the screen never downloads the
  // whole student body any more, only the page it shows.
  function filterParams(): Record<string, string> {
    const out: Record<string, string> = {};
    const q = query.trim(); if (q) out.q = q;
    if (deptFilter) out.department = deptFilter;
    if (yearFilter) out.year = yearFilter;
    if (sectionFilter) out.section = sectionFilter;
    if (bigFilter) out.bigGroup = bigFilter;
    if (statusFilter) out.status = statusFilter;
    return out;
  }
  async function load() {
    const params = new URLSearchParams({ ...filterParams(), page: String(page), pageSize: String(pageSize) });
    const [list, opts] = await Promise.all([
      fetch(`/api/admin/students?${params.toString()}`, { cache: "no-store" }),
      fetch("/api/admin/students/options", { cache: "no-store" }),
    ]);
    if (!list.ok) { setError("تعذر تحميل الطلاب."); return; }
    const data = await list.json();
    const rows: Student[] = Array.isArray(data) ? data : data.students ?? [];
    const count = Array.isArray(data) ? data.length : Number(data.total ?? 0);
    setTotal(count);
    setStudents(rows);
    // A filter narrowed the list under the current page: start again from the first.
    if (!Array.isArray(data) && !rows.length && count > 0 && page > 1) { setPage(1); return; }
    if (opts.ok) { const o = await opts.json(); setDepartments(o.departments ?? []); setGroups(o.groups ?? []); }
  }
  const filterKey = JSON.stringify(filterParams());
  useEffect(() => {
    if (user?.campusRole !== "system_admin") return;
    const timer = setTimeout(() => { void load(); }, query.trim() ? 250 : 0);
    return () => clearTimeout(timer);
  }, [user?.campusRole, filterKey, page, pageSize]);

  const rows = students ?? [];
  const size = pageSize || total || 1;
  const totalPages = Math.max(1, Math.ceil((total || 0) / size));
  const current = Math.min(page, totalPages);
  const visible = printAll ? printRows : rows;
  const sectionChoices = useMemo(() => {
    const set = new Set<number>();
    groups.forEach((g) => { if ((!deptFilter || g.departmentId === deptFilter) && (!yearFilter || String(g.year) === yearFilter)) set.add(g.section); });
    return [...set].sort((a, b) => a - b);
  }, [groups, deptFilter, yearFilter]);
  const bigChoices = useMemo(() => {
    const set = new Set<number>();
    groups.forEach((g) => { if (g.bigGroup && (!deptFilter || g.departmentId === deptFilter) && (!yearFilter || String(g.year) === yearFilter)) set.add(g.bigGroup); });
    return [...set].sort((a, b) => a - b);
  }, [groups, deptFilter, yearFilter]);
  const filtersOn = !!(query || deptFilter || yearFilter || sectionFilter || bigFilter || statusFilter);
  function resetFilters() { setQuery(""); setDeptFilter(""); setYearFilter(""); setSectionFilter(""); setBigFilter(""); setStatusFilter(""); setPage(1); }

  async function reveal(id: string) {
    if (revealed[id]) { setRevealed(({ [id]: _drop, ...rest }) => rest); return; }
    const r = await fetch("/api/admin/students/reveal", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    if (r.ok) { const d = await r.json(); setRevealed((prev) => ({ ...prev, [id]: d.nationalId })); setTimeout(() => setRevealed(({ [id]: _drop, ...rest }) => rest), 30000); }
  }
  // Neutralise spreadsheet formulas: cells starting with = + - @ tab or CR get a leading apostrophe.
  const safe = (v: unknown) => { const t = String(v ?? ""); return /^[=+\-@\t\r]/.test(t) ? `'${t}` : t; };
  // A full export contains every national ID in clear text (brief phase 1,
  // item 3): say so, and say it is recorded, before anything is written to disk.
  const confirmFullExport = (kind: string) => window.confirm(`ملف ${kind} يحتوي الأرقام القومية كاملة لجميع الطلاب المطابقين للفلاتر.\n\nالتصدير مسجّل في سجل التعديلات باسم حسابك. احفظ الملف في مكان آمن.\n\nهل تريد المتابعة؟`);
  async function exportCsv() {
    if (!confirmFullExport("CSV")) return;
    const r = await fetch("/api/admin/students", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ full: true, ...filterParams() }) });
    if (!r.ok) { setError("تعذر التصدير."); return; }
    const all: Student[] = await r.json();
    const head = ["الاسم", "البريد", "الرقم القومي", "كود الطالب", "القسم", "الفرقة", "المجموعة الكبيرة", "السكشن", "الحالة", "تاريخ التسجيل"];
    const cell = (v: unknown) => `"${safe(v).replace(/"/g, '""')}"`;
    const body = all.map((s) => [s.name, s.email, s.nationalId ? `'${s.nationalId}` : "", s.studentCode, s.department, s.year ? yearNames[s.year] : "", s.bigGroup ?? "", s.section ?? "", s.active ? "نشط" : "معطّل", s.registeredAt.slice(0, 10)].map(cell).join(","));
    const blob = new Blob(["\ufeff" + [head.map(cell).join(","), ...body].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "maw3ed-students.csv"; a.click(); URL.revokeObjectURL(a.href);
  }
  // The print view prints every filtered row, not just the page on screen.
  async function exportPdf() {
    if (!confirmFullExport("PDF")) return;
    setPrintAll(true);
    setPrintRows([]);
    const r = await fetch("/api/admin/students", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ full: true, ...filterParams() }) });
    if (r.ok) setPrintRows(await r.json());
    setTimeout(() => { window.print(); setPrintAll(false); setPrintRows([]); }, 250);
  }

  function openAdd() { setAddForm(emptyAdd); setLookup(null); setFormError(""); setAddOpen(true); }
  async function changeCode(value: string) {
    const code = value.replace(/\D/g, "").slice(0, 7);
    setAddForm((f) => ({ ...f, code }));
    if (code.length !== 7) { setLookup(null); return; }
    const r = await fetch("/api/admin/students/lookup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    const data: Lookup = await r.json().catch(() => ({ found: false }));
    setLookup(r.ok ? data : { found: false });
    if (r.ok && data.found) setAddForm((f) => ({ ...f, name: data.name ?? "", departmentId: data.departmentId ?? "", groupId: data.groupId ?? "" }));
  }
  async function submitAdd(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setFormError("");
    const roster = !!(lookup?.found && !lookup.claimed);
    const url = roster ? "/api/admin/students/create" : "/api/admin/accounts";
    const payload = roster
      ? { studentCode: addForm.code, email: addForm.email.trim(), password: addForm.password }
      : { name: addForm.name.trim(), email: addForm.email.trim(), password: addForm.password, campusRole: "student", departmentId: addForm.departmentId, groupId: addForm.groupId };
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const result = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setFormError(result.error ?? "تعذر إنشاء الحساب."); return; }
    setAddOpen(false); setNotice("تم إنشاء الحساب. سلّم الطالب البريد وكلمة المرور بطريقة آمنة."); await load();
  }
  function openEdit(student: Student) {
    setEditTarget(student);
    setEditForm({ name: student.name, email: student.email, studentCode: student.studentCode, departmentId: student.departmentId ?? "", groupId: student.groupId ?? "" });
    setFormError("");
  }
  const editGroups = useMemo(() => groups.filter((g) => g.departmentId === editForm.departmentId), [groups, editForm.departmentId]);
  async function submitEdit(event: React.FormEvent) {
    event.preventDefault(); if (!editTarget) return;
    setBusy(true); setFormError("");
    const r = await fetch("/api/admin/students/update", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: editTarget.id, ...editForm, name: editForm.name.trim(), email: editForm.email.trim() }) });
    const result = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setFormError(result.error ?? "تعذر حفظ التعديل."); return; }
    setEditTarget(null); setNotice("تم حفظ بيانات الطالب."); await load();
  }
  async function toggleActive(student: Student) {
    const r = await fetch("/api/admin/accounts", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: student.id, active: !student.active }) });
    const result = await r.json().catch(() => ({}));
    if (!r.ok) { setError(result.error ?? "تعذر تحديث الحالة."); return; }
    setNotice(student.active ? "تم تعطيل الحساب. لن يستطيع الطالب الدخول حتى تفعّله." : "تم تفعيل الحساب.");
    await load();
  }
  async function submitPassword(event: React.FormEvent) {
    event.preventDefault(); if (!pwTarget) return;
    if (pwValue.length < 12) { setFormError("كلمة المرور ١٢ حرفًا على الأقل."); return; }
    setBusy(true); setFormError("");
    const r = await fetch("/api/admin/accounts", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: pwTarget.id, password: pwValue }) });
    const result = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setFormError(result.error ?? "تعذر تغيير كلمة المرور."); return; }
    setPwTarget(null); setPwValue(""); setNotice("تم تغيير كلمة المرور. أبلغ الطالب بها بطريقة آمنة.");
  }
  async function submitDelete(event: React.FormEvent) {
    event.preventDefault(); if (!delTarget) return;
    setBusy(true); setFormError("");
    const r = await fetch("/api/admin/students/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: delTarget.id, confirm: delTyped.trim() }) });
    const result = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setFormError(result.error ?? "تعذر حذف الحساب."); return; }
    setDelTarget(null); setDelTyped(""); setNotice("تم حذف الحساب وكود الطالب صار متاحًا للتسجيل من جديد."); await load();
  }

  if (isPending || !session || user?.campusRole !== "system_admin") return <main className="auth-loading">جارٍ التحقق من الصلاحية…</main>;
  const delCode = delTarget ? (delTarget.studentCode || delTarget.email) : "";
  return <main className="students-page" dir="rtl">
    <header className="students-head no-print"><div><span className="students-kicker"><ShieldCheck size={14}/> بيانات حساسة · لمسؤول النظام فقط</span><h1><Users size={22}/> الطلاب المسجلون</h1><p>{students ? `${total} طالب${filtersOn ? " مطابق للفلاتر" : ""}` : "جارٍ التحميل…"}</p></div>
      <div className="students-actions"><button type="button" onClick={openAdd}><Plus size={16}/> إضافة طالب</button><button type="button" className="secondary" onClick={exportPdf}><FileText size={16}/> تصدير PDF</button><button type="button" className="secondary" onClick={exportCsv}><Download size={16}/> CSV</button><a href="/">رجوع للوحة</a></div></header>

    <section className="students-filters no-print">
      <input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder="بحث بالاسم أو البريد أو الكود أو الرقم القومي"/>
      <select aria-label="القسم" value={deptFilter} onChange={(e) => { setDeptFilter(e.target.value); setSectionFilter(""); setBigFilter(""); setPage(1); }}><option value="">كل الأقسام</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      <select aria-label="الفرقة" value={yearFilter} onChange={(e) => { setYearFilter(e.target.value); setSectionFilter(""); setBigFilter(""); setPage(1); }}><option value="">كل الفرق</option>{[1, 2, 3, 4].map((y) => <option key={y} value={String(y)}>{yearNames[y]}</option>)}</select>
      <select aria-label="السكشن" value={sectionFilter} onChange={(e) => { setSectionFilter(e.target.value); setPage(1); }}><option value="">كل السكاشن</option>{sectionChoices.map((s) => <option key={s} value={String(s)}>سكشن {s}</option>)}</select>
      <select aria-label="المجموعة الكبيرة" value={bigFilter} onChange={(e) => { setBigFilter(e.target.value); setPage(1); }}><option value="">كل المجموعات الكبيرة</option>{bigChoices.map((b) => <option key={b} value={String(b)}>المجموعة {b}</option>)}</select>
      <select aria-label="الحالة" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}><option value="">كل الحالات</option><option value="active">نشط</option><option value="disabled">معطّل</option></select>
      {filtersOn && <button type="button" className="link-button" onClick={resetFilters}>مسح الفلاتر</button>}
    </section>

    <div className="print-title">مَوعد · الطلاب المسجلون · {new Date().toLocaleDateString("ar-EG")}</div>
    {(error || notice) && <p className={error ? "students-message error no-print" : "students-message no-print"} role="status">{error || notice}{error && <button type="button" onClick={() => setError("")} aria-label="إغلاق">×</button>}{!error && <button type="button" onClick={() => setNotice("")} aria-label="إغلاق">×</button>}</p>}
    <div className="students-wrap"><table className="students-table"><thead><tr><th>#</th><th>الاسم</th><th>البريد</th><th>الرقم القومي</th><th>كود الطالب</th><th>القسم</th><th>الفرقة</th><th>المجموعة</th><th>السكشن</th><th>الحالة</th><th className="no-print">إجراءات</th></tr></thead><tbody>
      {visible.map((s, i) => <tr key={s.id} className={s.active ? undefined : "is-disabled"}><td data-label="#">{(current - 1) * size + i + 1}</td><td data-label="الاسم">{s.name}</td><td data-label="البريد" dir="ltr">{s.email}</td><td data-label="الرقم القومي" dir="ltr">{s.hasNationalId ? <>{revealed[s.id] ?? maskNationalId(s.nationalIdLast4)} <button type="button" className="inline-button no-print" onClick={() => reveal(s.id)} aria-label="إظهار أو إخفاء الرقم القومي">{revealed[s.id] ? "إخفاء" : "إظهار"}</button></> : "—"}</td><td data-label="كود الطالب" dir="ltr">{s.studentCode || "—"}</td><td data-label="القسم">{s.department}</td><td data-label="الفرقة">{s.year ? yearNames[s.year] : "—"}</td><td data-label="المجموعة">{s.bigGroup ?? "—"}</td><td data-label="السكشن">{s.section ?? "—"}</td><td data-label="الحالة"><span className={s.active ? "pill on" : "pill off"}>{s.active ? "نشط" : "معطّل"}</span></td>
        <td className="no-print"><div className="row-actions"><button type="button" onClick={() => openEdit(s)} title="تعديل البيانات"><Pencil size={14}/> تعديل</button><button type="button" onClick={() => { setPwTarget(s); setPwValue(""); setFormError(""); }} title="كلمة مرور جديدة"><KeyRound size={14}/> كلمة المرور</button><button type="button" onClick={() => void toggleActive(s)} title={s.active ? "تعطيل الحساب" : "تفعيل الحساب"}><Power size={14}/> {s.active ? "تعطيل" : "تفعيل"}</button><button type="button" className="danger" onClick={() => { setDelTarget(s); setDelTyped(""); setFormError(""); }} title="حذف الحساب"><Trash2 size={14}/> حذف</button></div></td></tr>)}
      {students && !rows.length && <tr><td colSpan={11} className="students-empty">{filtersOn ? "لا يوجد طالب مطابق للفلاتر." : "لا يوجد طلاب مسجلون بعد."}</td></tr>}
    </tbody></table></div>

    <footer className="students-pager no-print">
      <span>عرض {rows.length ? (current - 1) * size + 1 : 0}–{Math.min(current * size, total)} من {total}</span>
      <span className="pager-controls">
        <select aria-label="عدد الصفوف" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>{pageSizes.map((n) => <option key={n} value={n}>{n ? `${n} في الصفحة` : "الكل"}</option>)}</select>
        <button type="button" disabled={current <= 1} onClick={() => setPage(1)}>الأولى</button>
        <button type="button" disabled={current <= 1} onClick={() => setPage(current - 1)}>السابق</button>
        <span>صفحة {current} من {totalPages}</span>
        <button type="button" disabled={current >= totalPages} onClick={() => setPage(current + 1)}>التالي</button>
        <button type="button" disabled={current >= totalPages} onClick={() => setPage(totalPages)}>الأخيرة</button>
      </span>
    </footer>

    {addOpen && <Modal title="إضافة طالب" onClose={() => setAddOpen(false)}>
      <form className="modal-form" onSubmit={submitAdd}>
        <label>كود الطالب <small>اختياري — لو موجود في كشف الكلية يجيب الاسم والسكشن تلقائيًا</small></label>
        <input value={addForm.code} onChange={(e) => void changeCode(e.target.value)} inputMode="numeric" maxLength={7} placeholder="٧ أرقام"/>
        {lookup && <p className={lookup.found && !lookup.claimed ? "lookup ok" : "lookup warn"}>{lookup.found ? (lookup.claimed ? "هذا الكود مرتبط بحساب بالفعل." : `${lookup.name} · ${lookup.label || `سكشن ${lookup.section ?? "—"}`}`) : "الكود غير موجود في كشف الكلية، أكمل البيانات يدويًا."}</p>}
        <label>اسم الطالب</label>
        <input value={addForm.name} onChange={(e) => setAddForm({ ...addForm, name: e.target.value })} readOnly={!!(lookup?.found && !lookup.claimed)} required maxLength={120}/>
        <label>البريد الإلكتروني</label>
        <input type="email" dir="ltr" value={addForm.email} onChange={(e) => setAddForm({ ...addForm, email: e.target.value })} required/>
        <label>كلمة مرور مؤقتة <small>١٢ حرفًا على الأقل</small></label>
        <input type="text" dir="ltr" value={addForm.password} onChange={(e) => setAddForm({ ...addForm, password: e.target.value })} minLength={12} required/>
        {!(lookup?.found && !lookup.claimed) && <><label>القسم</label>
          <select value={addForm.departmentId} onChange={(e) => setAddForm({ ...addForm, departmentId: e.target.value, groupId: groups.find((g) => g.departmentId === e.target.value)?.id ?? "" })} required><option value="">اختر القسم</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <label>المجموعة</label>
          <select value={addForm.groupId} onChange={(e) => setAddForm({ ...addForm, groupId: e.target.value })} required><option value="">اختر المجموعة</option>{groups.filter((g) => g.departmentId === addForm.departmentId).map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select></>}
        {formError && <p className="modal-error">{formError}</p>}
        <div className="modal-actions"><button type="submit" className="primary" disabled={busy}>{busy ? "جارٍ الإنشاء…" : "إنشاء الحساب"}</button><button type="button" onClick={() => setAddOpen(false)}>إلغاء</button></div>
      </form>
    </Modal>}

    {editTarget && <Modal title={`تعديل بيانات ${editTarget.name}`} onClose={() => setEditTarget(null)}>
      <form className="modal-form" onSubmit={submitEdit}>
        <label>الاسم</label>
        <input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} required maxLength={120}/>
        <label>البريد الإلكتروني</label>
        <input type="email" dir="ltr" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} required/>
        <label>كود الطالب <small>تغيير الكود ينقل الطالب لسكشن الكود الجديد من الكشف</small></label>
        <input value={editForm.studentCode} onChange={(e) => setEditForm({ ...editForm, studentCode: e.target.value.replace(/\D/g, "").slice(0, 7) })} inputMode="numeric" maxLength={7} placeholder="اتركه فارغًا لو لا يوجد كود"/>
        <label>القسم</label>
        <select value={editForm.departmentId} onChange={(e) => setEditForm({ ...editForm, departmentId: e.target.value, groupId: groups.find((g) => g.departmentId === e.target.value)?.id ?? "" })} required><option value="">اختر القسم</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <label>المجموعة</label>
        <select value={editForm.groupId} onChange={(e) => setEditForm({ ...editForm, groupId: e.target.value })} required><option value="">اختر المجموعة</option>{editGroups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select>
        <p className="modal-hint">الرقم القومي مش قابل للتعديل من هنا؛ بيتسجل مرة واحدة وقت تسجيل الطالب.</p>
        {formError && <p className="modal-error">{formError}</p>}
        <div className="modal-actions"><button type="submit" className="primary" disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ التعديل"}</button><button type="button" onClick={() => setEditTarget(null)}>إلغاء</button></div>
      </form>
    </Modal>}

    {pwTarget && <Modal title={`كلمة مرور جديدة · ${pwTarget.name}`} onClose={() => setPwTarget(null)}>
      <form className="modal-form" onSubmit={submitPassword}>
        <label>كلمة المرور الجديدة <small>١٢ حرفًا على الأقل</small></label>
        <input type="text" dir="ltr" value={pwValue} onChange={(e) => setPwValue(e.target.value)} minLength={12} required autoFocus/>
        <p className="modal-hint">الحساب مش هيتغير غير كلمة المرور. سلّمها للطالب بطريقة آمنة.</p>
        {formError && <p className="modal-error">{formError}</p>}
        <div className="modal-actions"><button type="submit" className="primary" disabled={busy}>{busy ? "جارٍ التغيير…" : "تغيير كلمة المرور"}</button><button type="button" onClick={() => setPwTarget(null)}>إلغاء</button></div>
      </form>
    </Modal>}

    {delTarget && <Modal title="حذف الحساب" onClose={() => setDelTarget(null)}>
      <form className="modal-form" onSubmit={submitDelete}>
        <p className="modal-danger">هيحصل حذف نهائي لحساب <b>{delTarget.name}</b> ({delTarget.email}) مع رقمه القومي وبياناته، وكود الطالب <b dir="ltr">{delTarget.studentCode || "—"}</b> هيرجع متاح للتسجيل من جديد. الخطوة دي مش بتترجع.</p>
        <label>اكتب <b dir="ltr">{delCode}</b> لتأكيد الحذف</label>
        <input value={delTyped} onChange={(e) => setDelTyped(e.target.value)} dir="ltr" autoComplete="off"/>
        {formError && <p className="modal-error">{formError}</p>}
        <div className="modal-actions"><button type="submit" className="danger" disabled={busy || delTyped.trim() !== delCode}>{busy ? "جارٍ الحذف…" : "حذف الحساب نهائيًا"}</button><button type="button" onClick={() => setDelTarget(null)}>إلغاء</button></div>
      </form>
    </Modal>}
  </main>;
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return <div className="modal-backdrop no-print" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="modal-card"><header><h2>{title}</h2><button type="button" onClick={onClose} aria-label="إغلاق"><X size={16}/></button></header>{children}</div>
  </div>;
}
