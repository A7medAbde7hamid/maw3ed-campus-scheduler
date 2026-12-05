"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Users } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import DataState from "@/components/data-state";
import "../../approvals/review.css";

type Row = { id: string; departmentId: string; startsOn: string; endsOn: string; active: boolean; delegate: string; delegator: string; delegateEmail: string; note?: string | null };
type Colleague = { id: string; name: string; email: string; departmentId: string | null; role: string };

// The system admin's view of approval delegation: every delegation in the
// college, who handed the approve step to whom, and for how long. A department
// head sees his own on the approvals page.
export default function DelegationsPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user as ({ campusRole?: string } | undefined);
  const allowed = user?.campusRole === "system_admin";
  const [rows, setRows] = useState<Row[]>([]);
  const [colleagues, setColleagues] = useState<Colleague[]>([]);
  const [today, setToday] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [draft, setDraft] = useState({ delegateEmail: "", startsOn: "", endsOn: "", note: "" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/delegations", { cache: "no-store" }).catch(() => null);
    if (!response || !response.ok) { setStatus("error"); return; }
    const result = await response.json().catch(() => null);
    setRows(Array.isArray(result?.delegations) ? result.delegations : []);
    setColleagues(Array.isArray(result?.colleagues) ? result.colleagues.filter((person: Colleague) => person.role !== "student") : []);
    setToday(typeof result?.today === "string" ? result.today : "");
    setStatus("ready");
  }, []);

  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (!allowed) router.replace("/"); else void load(); }, [isPending, router, session, allowed, load]);

  async function send(body: Record<string, unknown>, done: string) {
    setBusy(true);
    const response = await fetch("/api/delegations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) { setMessage(result.error ?? "تعذر تنفيذ الطلب."); return false; }
    setMessage(done);
    await load();
    return true;
  }

  if (isPending || !session || !allowed) return <main className="auth-loading">جارٍ التحقق من الصلاحية…</main>;

  const active = rows.filter((row) => row.active).length;
  return <main className="review-shell" dir="rtl">
    <header><a href="/" className="review-brand"><span className="review-mark"><Users size={18}/></span><b>مَوعد</b></a><span>تفويض الاعتماد · مسؤول النظام</span><a href="/admin/review" className="button button-secondary">لوحة النشر ←</a></header>
    <section className="review-intro"><span>غياب رئيس القسم</span><h1>تفويض الاعتماد.</h1><p>رئيس القسم يفوّض زميلًا في نفس القسم ليؤدي خطوة الاعتماد عنه في فترة محددة. التفويض ينتهي وحده في تاريخ النهاية، ويعطي خطوة الاعتماد فقط.</p></section>
    {status === "error" ? <section className="review-list"><DataState tone="error" message="تعذر تحميل التفويضات." onRetry={load}/></section> : status === "loading" ? <section className="review-list"><DataState tone="loading" message="جارٍ تحميل التفويضات…"/></section> : <>
      <section className="review-list">
        <div className="review-list-head"><h2>إضافة تفويض</h2><span>{active} ساري · {rows.length} إجمالًا{today ? ` · اليوم ${today}` : ""}</span></div>
        <article><form onSubmit={async (event) => { event.preventDefault(); if (await send(draft, "حُفظ التفويض.")) setDraft({ delegateEmail: "", startsOn: "", endsOn: "", note: "" }); }} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", padding: "4px 0" }}>
          <label style={{ flex: "1 1 240px" }}>المفوَّض<select required value={draft.delegateEmail} onChange={(event) => setDraft({ ...draft, delegateEmail: event.target.value })}><option value="">اختر حسابًا</option>{colleagues.map((person) => <option key={person.id} value={person.email}>{person.name} · {person.role} · {person.departmentId ?? "بلا قسم"}</option>)}</select></label>
          <label style={{ flex: "0 0 150px" }}>من<input type="date" required value={draft.startsOn} onChange={(event) => setDraft({ ...draft, startsOn: event.target.value })}/></label>
          <label style={{ flex: "0 0 150px" }}>إلى<input type="date" required value={draft.endsOn} onChange={(event) => setDraft({ ...draft, endsOn: event.target.value })}/></label>
          <label style={{ flex: "1 1 180px" }}>سبب (اختياري)<input maxLength={200} value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} placeholder="سفر / إجازة"/></label>
          <button className="review-approve" type="submit" disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ التفويض"}</button>
        </form>
        <p style={{ fontSize: 10, color: "#8a909b", margin: "6px 0 0" }}>المفوَّض لازم يكون في نفس قسم صاحب التفويض. أقصى مدة ١٢٠ يومًا، وكل حفظ أو إلغاء يُسجَّل في سجل التعديلات.</p>
        {message && <p className="review-message" role="status">{message}</p>}</article>
      </section>
      <section className="review-list">
        <div className="review-list-head"><h2>التفويضات</h2><span>{rows.length}</span></div>
        {rows.length === 0 && <article><p style={{ fontSize: 12, color: "#718078" }}>لا يوجد تفويض مسجّل. رئيس القسم يستطيع إضافة تفويضه من صفحة الاعتماد.</p></article>}
        {rows.map((row) => <article key={row.id}>
          <div className="review-class"><strong>{row.delegate}</strong><span>{row.departmentId} · {row.startsOn} → {row.endsOn}{row.active ? "" : " · ملغى"}{row.note ? ` · ${row.note}` : ""}</span></div>
          <div className="review-actions">{row.active && <button className="review-return" disabled={busy} onClick={() => { if (window.confirm(`إلغاء تفويض ${row.delegate}؟`)) void send({ action: "cancel", id: row.id }, "أُلغي التفويض."); }}><RotateCcw size={15}/> إلغاء</button>}</div>
        </article>)}
      </section>
    </>}
  </main>;
}
