"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Check, RotateCcw, Trash2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import "../../approvals/review.css";

type Snapshot = { id: string; label: string; semester: string | null; sessionCount: number; createdAt: string; createdBy: string };

const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });
};

export default function ArchivePage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user as ({ campusRole?: string } | undefined);
  const allowed = user?.campusRole === "system_admin";
  const [rows, setRows] = useState<Snapshot[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setStatus("loading");
    const response = await fetch("/api/archive", { cache: "no-store" }).catch(() => null);
    if (!response || !response.ok) { setStatus("error"); return; }
    setRows(await response.json().catch(() => []));
    setStatus("ready");
  }, []);

  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (!allowed) router.replace("/"); else load(); }, [isPending, router, session, allowed, load]);

  async function act(body: Record<string, unknown>, done: string) {
    setBusy(true);
    const response = await fetch("/api/archive", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) { setMessage(result.error ?? "تعذر تنفيذ الطلب."); return false; }
    setMessage(done);
    await load();
    return true;
  }

  if (isPending || !session) return <main className="auth-loading">جارٍ التحقق…</main>;

  return <main className="review-shell" dir="rtl">
    <header><a href="/" className="review-brand"><span className="review-mark"><Check size={18}/></span><b>مَوعد</b></a><span>أرشيف الفصول · مسؤول النظام</span><a href="/admin/history" className="button button-secondary">سجل التعديلات ←</a></header>
    <section className="review-intro"><span>نسخة كاملة من الجدول</span><h1>الأرشيف.</h1><p>كل نسخة تحفظ الجدول كاملًا كما كان: القاعات والمواعيد والأقسام والمجموعات. الاستعادة تكتب نسخة جديدة في السجل، فما كان محفوظًا قبلها لا يضيع.</p></section>
    <section className="review-list">
      <div className="review-list-head"><h2>أرشفة الجدول الحالي</h2><span>{rows.length} نسخة</span></div>
      <article><div className="review-class"><strong>نسخة الآن</strong><span>{busy ? "جارٍ…" : ""}</span></div>
        <div className="review-actions"><button className="button button-primary" disabled={busy || status !== "ready"} onClick={() => act({}, "أُخذت نسخة من الجدول الحالي.")}><Archive size={16}/> أرشفة الجدول الحالي</button></div></article>
    </section>
    {status === "error" && <p className="review-message">تعذر تحميل الأرشيف. أعد المحاولة.</p>}
    <section className="review-list">
      <div className="review-list-head"><h2>النسخ المحفوظة</h2><span>{rows.length}</span></div>
      {rows.map((row) => <article key={row.id}>
        <div className="review-class"><strong>{row.label}</strong><span>{row.sessionCount} موعدًا · {formatDate(row.createdAt)} · {row.createdBy}</span></div>
        <div className="review-actions">
          <button className="button button-secondary" disabled={busy} onClick={() => { if (window.confirm(`استعادة «${row.label}»؟ سيصبح الجدول الحالي هو هذه النسخة، وتبقى النسخة الحالية محفوظة في سجل التعديلات.`)) act({ action: "restore", id: row.id }, "تمت الاستعادة."); }}><RotateCcw size={15}/> استعادة</button>
          <button className="button button-secondary" disabled={busy} onClick={() => { if (window.confirm(`حذف نسخة «${row.label}» نهائيًا؟`)) act({ action: "delete", id: row.id }, "حُذفت النسخة."); }}><Trash2 size={15}/> حذف</button>
        </div>
      </article>)}
      {status === "ready" && !rows.length && <div className="review-empty"><Archive size={24}/><b>لا توجد نسخ محفوظة بعد</b></div>}
    </section>
    {message && <p className="review-message" role="status">{message}</p>}
  </main>;
}
