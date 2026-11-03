"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, BookOpenCheck, CalendarDays, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import "./login.css";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [setupReady, setSetupReady] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/setup-status", { cache: "no-store" }).then((response) => response.json())
      .then((data) => setSetupReady(!data.initialized)).catch(() => setSetupReady(false));
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const result = await authClient.signIn.email({ email, password });
    setBusy(false);
    if (result.error) { setMessage(result.error.message ?? "راجع البريد وكلمة المرور أو تواصل مع مسؤول النظام."); return; }
    const account = result.data?.user;
    router.replace(account?.campusRole === "student" ? "/student" : account?.campusRole === "system_admin" ? "/admin/accounts" : account?.campusRole === "department_head" ? "/approvals" : "/");
  }

  async function createFirstAdmin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const result = await authClient.signUpFirstAdmin({ name, email, password });
    setBusy(false);
    if (result.error) { setMessage(result.error.message ?? "تعذر إنشاء الحساب. راجع البيانات وحاول مرة أخرى."); return; }
    if (result.needsConfirmation) {
      setMessage("تم إنشاء الحساب. افتح رسالة التأكيد في بريدك، ثم سجّل الدخول لإكمال إعداد مسؤول النظام.");
      setSetupReady(false);
      return;
    }
    router.replace("/admin/accounts");
  }

  return <main className="login-page" dir="rtl">
    <section className="login-story">
      <div className="login-brand"><span className="login-brand-mark"><CalendarDays size={20}/></span><strong>مَوعد</strong><span>MAW3ED</span></div>
      <div className="story-copy">
        <span className="story-kicker"><i/> كلية حلوان التكنولوجية الدولية</span>
        <h1>جدول أوضح.<br/><em>يوم دراسي أهدأ.</em></h1>
        <p>مساحة واحدة يتعاون فيها منسقو الأقسام على تنظيم القاعات، واكتشاف التعارضات قبل ما توصل للطلاب.</p>
      </div>
      <div className="story-foot"><BookOpenCheck size={17}/><span>تنسيق الجداول الدراسية للفصل الأول ٢٠٢٦ / ٢٠٢٧</span></div>
      <div className="story-orbit orbit-one"/><div className="story-orbit orbit-two"/>
    </section>
    <section className="login-side">
      <div className="login-card">
        <div className="login-card-heading"><div className="login-symbol"><ShieldCheck size={19}/></div><span>{setupReady ? "الحساب الأول للكلية" : "دخول بحساب الكلية"}</span></div>
        <h2>{setupReady ? "ابدأ بحساب المسؤول" : "أهلًا بيك"}</h2>
        <p className="login-lede">{setupReady ? "أنشئ الحساب الأول؛ بعد تسجيل الدخول يصبح مسؤول النظام ويضيف بقية الحسابات." : "سجّل دخولك لمتابعة جدول كليتك."}</p>
        <form className="login-form" onSubmit={setupReady ? createFirstAdmin : submit}>
          {setupReady && <><label htmlFor="campus-name">اسم مسؤول النظام</label><input id="campus-name" required value={name} onChange={(event)=>setName(event.target.value)} placeholder="الاسم بالكامل"/> </>}
          <label htmlFor="campus-email">البريد الإلكتروني الجامعي</label>
          <input id="campus-email" type="email" autoComplete="username" required value={email} onChange={(event)=>setEmail(event.target.value)} placeholder="name@university.edu.eg"/>
          <label htmlFor="campus-password">كلمة المرور {setupReady ? "(١٢ حرفًا على الأقل)" : ""}</label>
          <div className="password-field"><input id="campus-password" type={showPassword?"text":"password"} autoComplete={setupReady?"new-password":"current-password"} minLength={setupReady?12:undefined} required value={password} onChange={(event)=>setPassword(event.target.value)} placeholder="اكتب كلمة المرور"/><button type="button" aria-label={showPassword?"إخفاء كلمة المرور":"إظهار كلمة المرور"} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div>
          {message&&<p className="login-message" role="status">{message}</p>}
          <button className="login-submit" disabled={busy || setupReady === null} type="submit">{busy ? "جارٍ التحقق…" : setupReady ? "إنشاء حساب المسؤول" : "تسجيل الدخول"} <ArrowLeft size={16}/></button>
        </form>
        <p className="demo-note">{setupReady ? "الحساب الأول يُنشأ مرة واحدة من داخل صفحة الدخول، ولا توجد صفحة إعداد منفصلة." : "حسابات النظام ينشئها مسؤول النظام فقط. لا يوجد تسجيل عام."}</p>
        <div className="login-help">محتاج مساعدة؟ <span>تواصل مع مسؤول النظام في الكلية</span></div>
      </div>
      <footer className="login-footer"><span>© كلية حلوان التكنولوجية الدولية</span><span>منصة مَوعد</span></footer>
    </section>
  </main>;
}
