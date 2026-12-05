"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, Trash2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import "../../approvals/review.css";

type Building = { id: string; code: string; name: string; active: boolean; rooms: number };

export default function BuildingsPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user as ({ campusRole?: string } | undefined);
  const allowed = user?.campusRole === "system_admin";
  const [rows, setRows] = useState<Building[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [draft, setDraft] = useState({ id: "", code: "", name: "" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setStatus("loading");
    const response = await fetch("/api/buildings", { cache: "no-store" }).catch(() => null);
    if (!response || !response.ok) { setStatus("error"); return; }
    setRows(await response.json().catch(() => []));
    setStatus("ready");
  }, []);

  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (!allowed) router.replace("/"); else load(); }, [isPending, router, session, allowed, load]);

  async function send(body: Record<string, unknown>, done: string) {
    setBusy(true);
    const response = await fetch("/api/buildings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) { setMessage(result.error ?? "تعذر تنفيذ الطلب."); return false; }
    setMessage(done);
    await load();
    return true;
  }

  if (isPending || !session || !allowed) return <main className="auth-loading">جارٍ التحقق من الصلاحية…</main>;

  return <main className="review-shell" dir="rtl">
    <header><a href="/" className="review-brand"><span className="review-mark"><Check size={18}/></span><b>مَوعد</b></a><span>المباني · مسؤول النظام</span><a href="/admin/rooms" className="button button-secondary">إدارة القاعات ←</a></header>
    <section className="review-intro"><span>هيكل الحرم</span><h1>المباني.</h1><p>كل مبنى له كود واسم. القاعات تُنسب إلى المبنى بالكود، وإضافة مبنى جديد لا تحتاج تحديثًا للنظام.</p></section>
    <section className="review-list">
      <div className="review-list-head"><h2>{draft.id ? "تعديل مبنى" : "إضافة مبنى"}</h2><span>{rows.length} مبنى</span></div>
      <article><form onSubmit={async (event) => { event.preventDefault(); if (await send({ ...draft }, draft.id ? "تم تحديث المبنى." : "أُضيف المبنى.")) setDraft({ id: "", code: "", name: "" }); }} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", padding: "4px 0" }}>
        <label style={{ flex: "0 0 110px" }}>الكود<input required value={draft.code} maxLength={8} onChange={(event) => setDraft({ ...draft, code: event.target.value.toUpperCase() })} placeholder="H"/></label>
        <label style={{ flex: 1, minWidth: 180 }}>الاسم<input required value={draft.name} maxLength={60} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="مبنى الهندسة"/></label>
        <button className="button button-primary" type="submit" disabled={busy}>{busy ? "جارٍ…" : draft.id ? "حفظ" : "إضافة"}</button>
        {draft.id && <button className="button button-secondary" type="button" onClick={() => setDraft({ id: "", code: "", name: "" })}>إلغاء</button>}
      </form></article>
    </section>
    {status === "error" && <p className="review-message">تعذر تحميل المباني. أعد المحاولة.</p>}
    <section className="review-list">
      <div className="review-list-head"><h2>المباني المسجلة</h2><span>{rows.length}</span></div>
      {rows.map((row) => <article key={row.id}>
        <div className="review-class"><strong>{row.name}</strong><span>كود {row.code} · {row.rooms} قاعة {row.active ? "" : "· غير مفعّل"}</span></div>
        <div className="review-actions">
          <button className="button button-secondary" disabled={busy} onClick={() => setDraft({ id: row.id, code: row.code, name: row.name })}>تعديل</button>
          <button className="button button-secondary" disabled={busy} onClick={() => { if (window.confirm(`حذف مبنى «${row.name}»؟`)) send({ action: "delete", id: row.id }, "حُذف المبنى."); }}><Trash2 size={15}/> حذف</button>
        </div>
      </article>)}
      {status === "ready" && !rows.length && <div className="review-empty"><Building2 size={24}/><b>لا توجد مبانٍ مسجلة</b></div>}
    </section>
    {message && <p className="review-message" role="status">{message}</p>}
  </main>;
}
