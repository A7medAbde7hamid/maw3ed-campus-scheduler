"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, ShieldCheck } from "lucide-react";
import "../login/login.css";

export default function SetupPage() {
  const router = useRouter();
  const [form, setForm] = useState({ token: "", name: "", email: "", password: "" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const response = await fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json", "x-campus-setup-token": form.token }, body: JSON.stringify({ name: form.name, email: form.email, password: form.password }) });
    const result = await response.json().catch(() => ({})); setBusy(false);
    if (!response.ok) { setMessage(result.error ?? "تعذر إنشاء الحساب. تحقق من الرمز أو بيانات الاتصال."); return; }
    router.replace("/admin/accounts");
  }
  return <main className="login-page" dir="rtl"><section className="login-story"><div className="login-brand"><span className="login-brand-mark"><CalendarDays size={20}/></span><strong>مَوعد</strong><span>MAW3ED</span></div><div className="story-copy"><span className="story-kicker"><i/> إعداد آمن لمرة واحدة</span><h1>تجهيز<br/><em>مسؤول النظام.</em></h1><p>هذه الخطوة لا تعمل إلا قبل إنشاء أول حساب، وبالرمز السري الذي أُعدّ في إعدادات الاستضافة.</p></div><div className="story-foot"><ShieldCheck size={17}/><span>كلية حلوان التكنولوجية الدولية</span></div></section><section className="login-side"><div className="login-card"><div className="login-card-heading"><div className="login-symbol"><ShieldCheck size={19}/></div><span>الحساب الأول للكلية</span></div><h2>إعداد مسؤول النظام</h2><p className="login-lede">بعد الإعداد، يُغلق هذا المسار ويضيف المسؤول بقية الحسابات.</p><form className="login-form" onSubmit={submit}><label>رمز الإعداد لمرة واحدة</label><input required type="password" value={form.token} onChange={(e)=>setForm({...form,token:e.target.value})}/><label>اسم المسؤول</label><input required value={form.name} onChange={(e)=>setForm({...form,name:e.target.value})}/><label>البريد الجامعي</label><input required type="email" value={form.email} onChange={(e)=>setForm({...form,email:e.target.value})}/><label>كلمة المرور (١٢ حرفًا على الأقل)</label><input required minLength={12} type="password" value={form.password} onChange={(e)=>setForm({...form,password:e.target.value})}/>{message&&<p className="login-message" role="alert">{message}</p>}<button className="login-submit" disabled={busy} type="submit">{busy?"جارٍ الإعداد…":"إنشاء الحساب"}<ArrowRight size={16}/></button></form><p className="demo-note">لا تضع رمز الإعداد داخل المستودع أو تشاركه. يلزم إعداد MONGODB_URI وINITIAL_ADMIN_SETUP_TOKEN في Vercel.</p><a className="login-help" href="/login">العودة لتسجيل الدخول</a></div><footer className="login-footer"><span>© كلية حلوان التكنولوجية الدولية</span><span>منصة مَوعد</span></footer></section></main>;
}
