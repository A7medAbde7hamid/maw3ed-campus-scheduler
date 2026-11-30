"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import "../login/login.css";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void supabaseBrowser.auth.getUser().then(({ data }) => setReady(!!data.user));
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage("");
    if (password.length < 12) { setMessage("كلمة المرور ١٢ حرفًا على الأقل."); return; }
    if (password !== confirm) { setMessage("كلمتا المرور غير متطابقتين."); return; }
    setBusy(true);
    const updated = await supabaseBrowser.auth.updateUser({ password });
    if (updated.error) { setBusy(false); setMessage("تعذر تغيير كلمة المرور. الرابط ممكن يكون انتهى، اطلب رابط جديد من صفحة الدخول."); return; }
    await supabaseBrowser.auth.signOut();
    router.replace("/login?reset=done");
  }

  return <main className="login-page" dir="rtl">
    <section className="login-side" style={{ margin: "0 auto" }}>
      <div className="login-card">
        <h2>كلمة مرور جديدة</h2>
        {ready === false ? <>
          <p className="login-lede">الرابط غير صالح أو انتهت صلاحيته.</p>
          <a className="login-submit" href="/login">العودة لتسجيل الدخول</a>
        </> : <>
          <p className="login-lede">اكتب كلمة المرور الجديدة (١٢ حرفًا على الأقل).</p>
          <form className="login-form" onSubmit={submit}>
            <label htmlFor="new-password">كلمة المرور الجديدة</label>
            <input id="new-password" type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(e) => setPassword(e.target.value)} />
            <label htmlFor="confirm-password">تأكيد كلمة المرور</label>
            <input id="confirm-password" type="password" autoComplete="new-password" minLength={12} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            {message && <p className="login-message" role="status">{message}</p>}
            <button className="login-submit" disabled={busy || ready === null} type="submit">{busy ? "جارٍ الحفظ…" : "حفظ كلمة المرور"}</button>
          </form>
        </>}
      </div>
    </section>
  </main>;
}
