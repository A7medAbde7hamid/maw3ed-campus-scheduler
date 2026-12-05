"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Download, History, RotateCcw } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import DataState from "@/components/data-state";
import "../../approvals/review.css";

type Version = { id: string; version: number; newVersion: number; action: string; createdAt: string; actor: string; sessionCount: number };
const actionLabel: Record<string, string> = {
  "schedule-save": "حفظ جدول",
  "schedule-restore": "رجوع لنسخة سابقة",
  "schedule-import": "استيراد ملف",
  "maintenance-create": "إضافة صيانة",
  "maintenance-delete": "حذف صيانة",
  "room-create": "إضافة قاعة",
  "settings-save": "تعديل إعدادات",
  "session-online": "تحويل موعد أونلاين",
  "session-onsite": "إرجاع موعد لقاعته",
  "demo-cleanup": "حذف بيانات تجريبية",
  "account-email-confirm": "تأكيد بريد يدويًا",
  "account-email-resend": "إعادة إرسال تأكيد",
  "room-update": "تعديل بيانات قاعة",
  "session-published-edit": "تعديل موعد منشور",
};

export default function HistoryPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user as { campusRole?: string } | undefined;
  const [versions, setVersions] = useState<Version[]>([]);
  const [currentVersion, setCurrentVersion] = useState<number | null>(null);
  const [available, setAvailable] = useState(true);
  const [notice, setNotice] = useState("");
  const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (user?.campusRole !== "system_admin") router.replace("/"); }, [isPending, router, session, user?.campusRole]);

  const load = useCallback(async () => {
    setStatus("loading"); setNotice("");
    try {
      const response = await fetch("/api/admin/history", { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "failed");
      setVersions(Array.isArray(result.versions) ? result.versions : []);
      setCurrentVersion(typeof result.currentVersion === "number" ? result.currentVersion : null);
      setAvailable(result.available !== false);
      if (result.message) setNotice(result.message);
      setStatus("ready");
    } catch { setStatus("error"); }
  }, []);

  useEffect(() => { if (user?.campusRole === "system_admin") void load(); }, [user?.campusRole, load]);

  async function restore(version: Version) {
    if (currentVersion === null) return;
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/admin/history", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "restore", historyId: version.id, expectedVersion: currentVersion }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setNotice(result.error ?? "تعذر الرجوع إلى النسخة."); return; }
      setNotice(result.warning ?? `تم الرجوع إلى النسخة ${version.version}. أصبحت النسخة الحالية ${result.version}.`);
      setPendingId(null);
      await load();
    } catch { setNotice("تعذر الرجوع إلى النسخة."); }
    finally { setBusy(false); }
  }

  async function exportBackup() {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/admin/history", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "export" }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setNotice(result.error ?? "تعذر تصدير النسخة الاحتياطية."); return; }
      const blob = new Blob([JSON.stringify({ version: result.version, exportedAt: result.exportedAt, schedule: result.schedule }, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = `maw3ed-schedule-v${result.version}.json`;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(result.warning ?? `تم تصدير النسخة ${result.version} كملف JSON.`);
    } catch { setNotice("تعذر تصدير النسخة الاحتياطية."); }
    finally { setBusy(false); }
  }

  if (isPending || !session || user?.campusRole !== "system_admin") return <main className="auth-loading">جارٍ التحقق من الصلاحية…</main>;

  return <main className="review-shell" dir="rtl">
    <header>
      <a href="/admin/accounts" className="review-brand"><span className="review-mark"><Check size={18} /></span><b>مَوعد</b></a>
      <span>سجل نسخ الجدول · مسؤول النظام</span>
      <button onClick={() => authClient.signOut().then(() => router.replace("/login"))}>خروج</button>
    </header>
    <section className="review-intro">
      <span>النسخ السابقة</span>
      <h1>كل حفظ محفوظ.</h1>
      <p>قبل كل تعديل على الجدول تُحفظ نسخة من الحالة السابقة. يمكن الرجوع إلى أي نسخة من آخر ٣٠ نسخة، والتصدير نسخة احتياطية كاملة بصيغة JSON.</p>
    </section>
    {notice && <p className="review-message" role="status">{notice}</p>}
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "0 0 14px" }}>
      <button className="review-return" disabled={busy} onClick={exportBackup} style={{ display: "inline-flex", gap: 6, alignItems: "center", padding: "9px 12px", borderRadius: 8, fontSize: 12 }}>
        <Download size={15} /> تصدير نسخة احتياطية JSON
      </button>
      <button className="review-return" disabled={busy} onClick={() => void load()} style={{ display: "inline-flex", gap: 6, alignItems: "center", padding: "9px 12px", borderRadius: 8, fontSize: 12 }}>
        <History size={15} /> تحديث القائمة
      </button>
    </div>
    <section className="review-list">
      <div className="review-list-head">
        <h2>النسخ المحفوظة</h2>
        <span>{currentVersion !== null ? `النسخة الحالية ${currentVersion}` : ""}</span>
      </div>
      {status === "loading" && <DataState tone="loading" message="جارٍ تحميل سجل النسخ…" />}
      {status === "error" && <DataState tone="error" message="تعذر تحميل سجل النسخ. تأكد من اتصالك ثم حاول مرة أخرى." onRetry={() => void load()} />}
      {status === "ready" && !available && <div className="review-empty"><History size={26} /><b>سجل النسخ غير مُفعّل بعد</b><span>لم تُطبَّق ترحيلة قاعدة البيانات الخاصة بالسجل. النسخ لا تُحفظ حتى تفعيلها.</span></div>}
      {status === "ready" && available && !versions.length && <div className="review-empty"><History size={26} /><b>لا توجد نسخ محفوظة بعد</b><span>ستظهر هنا أول نسخة بعد أول تعديل على الجدول.</span></div>}
      {status === "ready" && versions.map((version) => <article key={version.id}>
        <div className="review-class">
          <strong>النسخة {version.version} ← {version.newVersion}</strong>
          <span>{actionLabel[version.action] ?? version.action} · {version.actor}</span>
          <small>{new Date(version.createdAt).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" })} · {version.sessionCount} موعدًا</small>
        </div>
        <div className="review-actions">
          {pendingId === version.id ? <>
            <button className="review-approve" disabled={busy} onClick={() => void restore(version)}><Check size={15} /> تأكيد الرجوع</button>
            <button className="review-return" disabled={busy} onClick={() => setPendingId(null)}>إلغاء</button>
          </> : <button className="review-return" disabled={busy} onClick={() => setPendingId(version.id)}><RotateCcw size={15} /> رجوع لهذه النسخة</button>}
        </div>
      </article>)}
    </section>
    <footer className="review-footer">الرجوع يستبدل الجدول الحالي بالنسخة المختارة ويحفظ الحالة الحالية كنسخة قبل الاستبدال، فلا يضيع شيء.</footer>
  </main>;
}
