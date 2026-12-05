"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, KeyRound, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { supabaseBrowser } from "@/lib/supabase/client";
import "../../approvals/review.css";

type Factor = { id: string; friendly_name?: string | null; status: string };

export default function SecurityPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user as ({ campusRole?: string; email?: string } | undefined);
  const allowed = ["system_admin", "schedule_coordinator", "department_head", "department_officer"].includes(user?.campusRole ?? "");
  const [factors, setFactors] = useState<Factor[]>([]);
  const [level, setLevel] = useState<{ current: string | null; next: string | null }>({ current: null, next: null });
  const [enrolling, setEnrolling] = useState<{ factorId: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [list, assurance] = await Promise.all([supabaseBrowser.auth.mfa.listFactors(), supabaseBrowser.auth.mfa.getAuthenticatorAssuranceLevel()]);
    setFactors(((list.data?.totp ?? []) as Factor[]).filter((factor) => factor.status === "verified"));
    setLevel({ current: assurance.data?.currentLevel ?? null, next: assurance.data?.nextLevel ?? null });
  }, []);

  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (!allowed) router.replace("/"); else void load(); }, [isPending, router, session, allowed, load]);

  async function startEnroll() {
    setBusy(true); setMessage("");
    const { data, error } = await supabaseBrowser.auth.mfa.enroll({ factorType: "totp", friendlyName: `مَوعد ${new Date().toISOString().slice(0, 10)}` });
    setBusy(false);
    if (error || !data) { setMessage(error?.message ?? "تعذر بدء التسجيل."); return; }
    setEnrolling({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }

  async function confirmEnroll() {
    if (!enrolling) return;
    setBusy(true); setMessage("");
    const challenge = await supabaseBrowser.auth.mfa.challenge({ factorId: enrolling.factorId });
    if (challenge.error || !challenge.data) { setBusy(false); setMessage(challenge.error?.message ?? "تعذر إنشاء التحدي."); return; }
    const verified = await supabaseBrowser.auth.mfa.verify({ factorId: enrolling.factorId, challengeId: challenge.data.id, code: code.trim() });
    setBusy(false);
    if (verified.error) { setMessage("الكود غير صحيح. جرّب الكود الظاهر الآن في التطبيق."); return; }
    await fetch("/api/mfa-state", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ enrolled: true }) });
    setEnrolling(null); setCode(""); setMessage("تم تفعيل التحقق بخطوتين على حسابك."); await load();
  }

  async function removeFactor(factor: Factor) {
    if (!window.confirm("إيقاف التحقق بخطوتين على هذا الحساب؟")) return;
    setBusy(true);
    const { error } = await supabaseBrowser.auth.mfa.unenroll({ factorId: factor.id });
    setBusy(false);
    if (!error) await fetch("/api/mfa-state", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ enrolled: false }) });
    setMessage(error ? "تعذر إيقاف العامل." : "أُوقف التحقق بخطوتين.");
    await load();
  }

  if (isPending || !session || !allowed) return <main className="auth-loading">جارٍ التحقق من الصلاحية…</main>;
  const on = factors.length > 0;

  return <main className="review-shell" dir="rtl">
    <header><a href="/" className="review-brand"><span className="review-mark"><Check size={18}/></span><b>مَوعد</b></a><span>أمان الحساب</span><a href="/admin/accounts" className="button button-secondary">الحسابات ←</a></header>
    <section className="review-intro"><span>خطوة ثانية عند الدخول</span><h1>التحقق بخطوتين.</h1><p>أضف تطبيق مصادقة (Google Authenticator أو ما يشبهه) لحسابك. الكود يتغير كل ٣٠ ثانية، ويُطلب منك عند الدخول بعد تفعيله.</p></section>
    <section className="review-list">
      <div className="review-list-head"><h2>حالة حسابك</h2><span>{user?.email ?? ""}</span></div>
      <article>
        <div className="review-class"><strong>{on ? "التحقق بخطوتين مفعّل" : "التحقق بخطوتين غير مفعّل"}</strong><span>{on ? `${factors.length} تطبيق مصادقة مسجل` : "حسابك محمي بكلمة المرور فقط"}</span></div>
        <div className="review-instructor">مستوى الجلسة الحالية: {level.current === "aal2" ? "مؤكد بعاملين" : "كلمة المرور فقط"}{level.next === "aal2" ? " · الحساب يطلب خطوة ثانية" : ""}</div>
        <div className="review-actions">
          {!enrolling && !on && <button className="button button-primary" disabled={busy} onClick={startEnroll}><ShieldCheck size={16}/> تفعيل التحقق بخطوتين</button>}
          {!enrolling && on && <button className="button button-secondary" disabled={busy} onClick={() => removeFactor(factors[0])}>إيقاف التحقق</button>}
        </div>
      </article>
    </section>
    {enrolling && <section className="review-list">
      <div className="review-list-head"><h2>امسح الكود</h2><span>ثم اكتب الأرقام</span></div>
      <article>
        <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap", padding: "6px 0" }}>
          <img src={enrolling.qr} alt="رمز QR لتطبيق المصادقة" width={180} height={180} />
          <div style={{ flex: 1, minWidth: 220 }}>
            <p style={{ fontSize: 12, margin: "0 0 6px" }}>لو لم يعمل المسح، اكتب هذا المفتاح في التطبيق:</p>
            <code dir="ltr" style={{ display: "block", fontSize: 12, background: "#f4f7f5", padding: "8px 10px", borderRadius: 8, wordBreak: "break-all" }}>{enrolling.secret}</code>
            <label style={{ display: "block", marginTop: 12 }}>الكود من التطبيق<input inputMode="numeric" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} placeholder="123456" dir="ltr"/></label>
            <div className="review-actions" style={{ marginTop: 10 }}>
              <button className="button button-primary" disabled={busy || code.length !== 6} onClick={confirmEnroll}><KeyRound size={15}/> تأكيد التفعيل</button>
              <button className="button button-secondary" disabled={busy} onClick={() => { setEnrolling(null); setCode(""); }}>إلغاء</button>
            </div>
          </div>
        </div>
      </article>
    </section>}
    {message && <p className="review-message" role="status">{message}</p>}
  </main>;
}
