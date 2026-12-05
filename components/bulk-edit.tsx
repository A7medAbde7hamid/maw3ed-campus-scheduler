"use client";
import { useMemo, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { applyBulkPatch } from "@/lib/bulk-edit";
import { formatTime } from "@/lib/time";
import type { Department, Room, Session } from "@/lib/types";

const weekdays = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const STATUS: Record<string, string> = { draft: "مسودة", submitted: "مرسل", department_reviewed: "مراجعة القسم", coordinator_reviewed: "المراجعة العامة", approved: "معتمد", published: "منشور" };

// Bulk edit changes one field across many appointments in a single save, so the
// published-change confirmation and the server's conflict check run once, on the
// whole batch, instead of once per appointment.
export default function BulkEdit({ sessions, rooms, departments, onClose, onApply }: {
  sessions: Session[];
  rooms: Room[];
  departments: Department[];
  onClose: () => void;
  onApply: (updates: Session[]) => void;
}) {
  const [department, setDepartment] = useState("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [roomId, setRoomId] = useState("");
  const [type, setType] = useState("");
  const [instructor, setInstructor] = useState("");

  const visible = useMemo(() => sessions.filter((session) => {
    if (department !== "all" && session.departmentId !== department) return false;
    const text = query.trim();
    if (!text) return true;
    return `${session.title} ${session.course} ${session.instructor ?? ""}`.includes(text);
  }).sort((a, b) => a.day - b.day || a.start - b.start), [sessions, department, query]);

  const patch = { ...(roomId ? { roomId } : {}), ...(type ? { type: type as Session["type"] } : {}), ...(instructor.trim() ? { instructor } : {}) };
  const updates = applyBulkPatch(visible, selected, patch);
  const ready = selected.length > 0 && updates.length > 0;
  const toggle = (id: string) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const allVisible = visible.length > 0 && visible.every((session) => selected.includes(session.id));

  return <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="bulk-title">
    <div className="modal-top"><div><div className="panel-overline">تعديل جماعي</div><h2 id="bulk-title">تغيير حقل واحد على عدة مواعيد</h2></div><button className="small-icon-button" onClick={onClose} aria-label="إغلاق"><X size={18}/></button></div>
    <div className="modal-form">
      <p className="modal-hint">اختر المواعيد، ثم املأ الحقل الذي تريد تغييره فقط. الحقول الفارغة تبقى كما هي.</p>
      <div className="form-row">
        <label>القسم<select value={department} onChange={(event) => { setDepartment(event.target.value); setSelected([]); }}><option value="all">كل الأقسام</option>{departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>بحث<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="اسم المادة أو المحاضر"/></label>
      </div>
      <div className="form-row">
        <label>القاعة الجديدة<select value={roomId} onChange={(event) => setRoomId(event.target.value)}><option value="">بدون تغيير</option>{rooms.filter((room) => room.state === "available").map((room) => <option key={room.id} value={room.id}>{room.name}{room.kind ? ` · ${room.kind}` : ""}</option>)}</select></label>
        <label>النوع الجديد<select value={type} onChange={(event) => setType(event.target.value)}><option value="">بدون تغيير</option>{["محاضرة", "سكشن", "معمل"].map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      </div>
      <label>المحاضر الجديد<input value={instructor} onChange={(event) => setInstructor(event.target.value)} placeholder="اتركه فارغًا لعدم التغيير"/></label>
      <div className="bulk-list">
        <div className="bulk-head"><label><input type="checkbox" checked={allVisible} onChange={() => setSelected(allVisible ? [] : visible.map((session) => session.id))}/> تحديد الكل</label><span>{selected.length} محدد من {visible.length}</span></div>
        {visible.map((session) => <label className="bulk-row" key={session.id}>
          <input type="checkbox" checked={selected.includes(session.id)} onChange={() => toggle(session.id)}/>
          <span className="bulk-day">{weekdays[session.day]}</span>
          <span className="bulk-time" dir="ltr">{formatTime(session.start)}–{formatTime(session.end)}</span>
          <span className="bulk-title">{session.title}</span>
          <span className="bulk-room">{rooms.find((room) => room.id === session.roomId)?.name ?? session.roomId}</span>
          <span className="bulk-status">{STATUS[session.status ?? "draft"] ?? ""}</span>
        </label>)}
        {!visible.length && <p className="bell-empty">لا توجد مواعيد تطابق هذا الاختيار.</p>}
      </div>
      <div className="modal-actions">
        <button type="button" className="button button-secondary" onClick={onClose}>إلغاء</button>
        <button type="button" className="button button-primary" disabled={!ready} onClick={() => onApply(updates)}><SlidersHorizontal size={16}/> تطبيق على {updates.length || 0}</button>
      </div>
    </div>
  </section></div>;
}
