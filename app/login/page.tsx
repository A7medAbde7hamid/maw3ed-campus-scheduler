"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, BookOpenCheck, CalendarDays, Eye, EyeOff, ShieldCheck } from "lucide-react";
import "./login.css";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");

  function openDemo() {
    sessionStorage.setItem("maw3ed-demo-session", "coordinator");
    router.replace("/");
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(email && password ? "تسجيل الدخول بالحسابات الجامعية سيتاح بعد ربط نظام حسابات الكلية." : "اكتب البريد الإلكتروني وكلمة المرور.");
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
        <div className="login-card-heading"><div className="login-symbol"><ShieldCheck size={19}/></div><span>دخول منسقي الجداول</span></div>
        <h2>أهلًا بيك</h2>
        <p className="login-lede">سجّل دخولك لمتابعة جدول كليتك.</p>
        <form className="login-form" onSubmit={submit}>
          <label htmlFor="campus-email">البريد الإلكتروني الجامعي</label>
          <input id="campus-email" type="email" autoComplete="username" value={email} onChange={(event)=>setEmail(event.target.value)} placeholder="name@university.edu.eg"/>
          <label htmlFor="campus-password">كلمة المرور</label>
          <div className="password-field"><input id="campus-password" type={showPassword?"text":"password"} autoComplete="current-password" value={password} onChange={(event)=>setPassword(event.target.value)} placeholder="اكتب كلمة المرور"/><button type="button" aria-label={showPassword?"إخفاء كلمة المرور":"إظهار كلمة المرور"} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div>
          {message&&<p className="login-message" role="status">{message}</p>}
          <button className="login-submit" type="submit">تسجيل الدخول <ArrowLeft size={16}/></button>
        </form>
        <div className="login-divider"><span>للتجربة الآن</span></div>
        <button className="demo-login" type="button" onClick={openDemo}><span><CalendarDays size={17}/></span> دخول العرض التجريبي</button>
        <p className="demo-note">النسخة الحالية تستخدم بيانات توضيحية. تسجيل الدخول الفعلي يتطلب ربط حسابات الكلية.</p>
        <div className="login-help">محتاج مساعدة؟ <span>تواصل مع مسؤول النظام في الكلية</span></div>
      </div>
      <footer className="login-footer"><span>© كلية حلوان التكنولوجية الدولية</span><span>منصة مَوعد</span></footer>
    </section>
  </main>;
}
