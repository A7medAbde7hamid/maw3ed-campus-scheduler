"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarRange } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import DataState from "@/components/data-state";
import "../../login/login.css";

// Who builds which years. The department officer sets this for his own creators,
// the system admin for everyone; the server enforces both scopes, this screen only
// shows what the account may see.
type Creator = { id: string; name: string; email: string; departmentId?: string; departmentName?: string; scheduleYears?: number[] | null; active?: boolean };

const yearNames: Record<number, string> = { 1: "الأولى", 2: "الثانية", 3: "الثالثة", 4: "الرابعة" };

export default function CreatorsPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user as { campusRole?: string } | undefined;
  const allowed = user?.campusRole === "system_admin" || user?.campusRole === "department_officer";
  const [creators, setCreators] = useState<Creator[] | null>(null);
  const [draft, setDraft] = useState<Record<string, number[]>>({});
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (isPending) return;
    if (!session) router.replace("/login");
    else if (!allowed) router.replace("/");
  }, [isPending, router, session, allowed]);

  const load = useCallback(async () => {
    setError("");
    try {
      const [accounts, schedule] = await Promise.all([fetch("/api/admin/accounts", { cache: "no-store" }), fetch("/api/schedule", { cache: "no-store" })]);
      if (!accounts.ok) throw new Error("accounts");
      const list = await accounts.json();
      const departments = schedule.ok ? ((await schedule.json()).departments ?? []) : [];
      const rows: Creator[] = (Array.isArray(list) ? list : [])
        .filter((item: Creator & { campusRole?: string }) => (item as { campusRole?: string }).campusRole === "schedule_creator")
        .map((item: Creator & { campusRole?: string; scheduleYears?: number[] | null }) => ({ ...item, scheduleYears: item.scheduleYears ?? null, departmentName: departments.find((department: { id: string }) => department.id === item.departmentId)?.name }));
      setCreators(rows);
      setDraft(Object.fromEntries(rows.map((row) => [row.id, row.scheduleYears ?? []])));
    } catch { setError("تعذر تحميل منشئي الجداول."); }
  }, []);

  useEffect(() => { if (allowed) void load(); }, [allowed, load]);

  async function save(creator: Creator) {
    const years = draft[creator.id] ?? [];
    if (!years.length) { setMessage("اختر سنة واحدة على الأقل."); return; }
    setBusy(creator.id); setMessage("");
    try {
      const response = await fetch("/api/admin/accounts", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: creator.id, scheduleYears: years }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error ?? "تعذر حفظ السنوات."); return; }
      setCreators((current) => (current ?? []).map((row) => row.id === creator.id ? { ...row, scheduleYears: [...years].sort((a, b) => a - b) } : row));
      setMessage(`تم حفظ سنوات ${creator.name}: ${[...years].sort((a, b) => a - b).map((year) => yearNames[year]).join("، ")}.`);
    } finally { setBusy(""); }
  }

  return <main className="login-page" dir="rtl"><section className="login-side"><div className="login-card" style={{ width: "min(100%,720px)" }}>
    <div className="login-card-heading"><div className="login-symbol"><CalendarRange size={19} /></div><span>توزيع السنوات</span></div>
    <h2>سنوات منشئي الجداول</h2>
    <p className="login-lede">كل منشئ جدول يعمل على السنوات المسندة إليه داخل قسمه. اختر أي مجموعة سنوات ثم احفظ.</p>
    {error && <DataState tone="error" message={error} onRetry={load} />}
    {!error && !creators && <DataState tone="loading" message="جارٍ تحميل المنشئين…" />}
    {creators && !creators.length && <p style={{ color: "#718078" }}>لا يوجد منشئو جداول بعد. ينشئهم مسؤول النظام من صفحة الحسابات.</p>}
    {(creators ?? []).map((creator) => <div key={creator.id} style={{ borderTop: "1px solid #edf0ed", padding: "12px 0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <strong>{creator.name}</strong>
        <span style={{ color: "#67736d", fontSize: 12 }} dir="ltr">{creator.email}</span>
        <span style={{ color: "#67736d", fontSize: 12 }}>{creator.departmentName ?? creator.departmentId ?? ""}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        {[1, 2, 3, 4].map((year) => <label key={year} style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <input type="checkbox" checked={(draft[creator.id] ?? []).includes(year)} onChange={(event) => setDraft((current) => ({ ...current, [creator.id]: event.target.checked ? [...(current[creator.id] ?? []), year].sort((a, b) => a - b) : (current[creator.id] ?? []).filter((item) => item !== year) }))} />
          {yearNames[year]}
        </label>)}
        <button type="button" className="login-submit" style={{ width: "auto", padding: "8px 16px" }} disabled={busy === creator.id} onClick={() => void save(creator)}>{busy === creator.id ? "جارٍ الحفظ…" : "حفظ السنوات"}</button>
      </div>
    </div>)}
    {message && <p className="login-message" role="status">{message}</p>}
    <div style={{ marginTop: 18, display: "flex", gap: 12, fontSize: 12 }}><a href="/" style={{ color: "inherit" }}>الرئيسية ←</a>{user?.campusRole === "system_admin" && <a href="/admin/accounts" style={{ color: "inherit" }}>إدارة الحسابات ←</a>}</div>
  </div></section></main>;
}
