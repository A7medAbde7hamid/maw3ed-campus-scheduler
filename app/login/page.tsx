"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, BookOpenCheck, CalendarDays, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { supabaseBrowser } from "@/lib/supabase/client";
import "./login.css";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [setupReady, setSetupReady] = useState<boolean | null>(null);
  const [existingAdminLogin, setExistingAdminLogin] = useState(true);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  // Set when the account has an authenticator enrolled: the password alone leaves
  // the session at aal1, so the second step happens before the app opens.
  const [mfa, setMfa] = useState<{ factorId: string; role?: string } | null>(null);
  const [mfaCode, setMfaCode] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("reset") === "done") setMessage("تم تغيير كلمة المرور. سجّل الدخول بالجديدة.");
  }, []);

  useEffect(() => {
    fetch("/api/setup-status", { cache: "no-store" }).then((response) => response.json())
      .then((data) => setSetupReady(!data.initialized)).catch(() => setSetupReady(false));
  }, []);

  const ADMIN_ROLES = ["system_admin", "department_head", "schedule_coordinator", "department_officer"];
  function go(role?: string) {
    router.replace(role === "student" ? "/student" : role === "department_head" ? "/approvals" : "/");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const result = await authClient.signIn.email({ email, password });
    setBusy(false);
    if (result.error) { setMessage(result.error.message ?? "راجع البريد وكلمة المرور أو تواصل مع مسؤول النظام."); return; }
    const role = result.data?.user?.campusRole;
    const [level, list] = await Promise.all([supabaseBrowser.auth.mfa.getAuthenticatorAssuranceLevel(), supabaseBrowser.auth.mfa.listFactors()]);
    const verified = ((list.data?.totp ?? []) as { id: string; status: string }[]).filter((factor) => factor.status === "verified");
    if (level.data?.nextLevel === "aal2" && level.data?.currentLevel === "aal1" && verified[0]) { setMfa({ factorId: verified[0].id, role }); return; }
    // An administrator without an authenticator goes straight to setting one up.
    // Nothing is blocked; the screen is simply the next step.
    if (role && ADMIN_ROLES.includes(role) && !verified.length) { router.replace("/admin/security"); return; }
    go(role);
  }

  async function confirmMfa(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mfa) return;
    setBusy(true); setMessage("");
    const challenge = await supabaseBrowser.auth.mfa.challenge({ factorId: mfa.factorId });
    if (challenge.error || !challenge.data) { setBusy(false); setMessage("تعذر بدء التحقق. أعد المحاولة."); return; }
    const verified = await supabaseBrowser.auth.mfa.verify({ factorId: mfa.factorId, challengeId: challenge.data.id, code: mfaCode.trim() });
    setBusy(false);
    if (verified.error) { setMessage("الكود غير صحيح. جرّب الكود الظاهر الآن في التطبيق."); return; }
    const role = mfa.role;
    setMfa(null); setMfaCode("");
    go(role);
  }

  async function sendReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const sent = await supabaseBrowser.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/auth/callback?next=/reset-password` });
    setBusy(false);
    if (sent.error && /rate|seconds|limit/i.test(sent.error.message)) { setMessage("استنى دقيقة وحاول مرة تانية."); return; }
    setForgot(false);
    setMessage("لو البريد ده مسجل عندنا، هيوصله رابط لتغيير كلمة المرور خلال دقيقة. راجع الـSpam كمان.");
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

  const creatingFirstAdmin = setupReady === true && !existingAdminLogin;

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
        <div className="login-card-heading"><div className="login-symbol"><ShieldCheck size={19}/></div><span>{creatingFirstAdmin ? "الحساب الأول للكلية" : setupReady ? "دخول مسؤول النظام الأول" : "دخول بحساب الكلية"}</span></div>
        <h2>{creatingFirstAdmin ? "ابدأ بحساب المسؤول" : setupReady ? "أهلًا بيك" : "أهلًا بيك"}</h2>
        <p className="login-lede">{creatingFirstAdmin ? "أنشئ الحساب الأول؛ بعد تسجيل الدخول يصبح مسؤول النظام ويضيف بقية الحسابات." : setupReady ? "سجّل بالحساب الموجود لإعداده كمسؤول النظام الأول." : "سجّل دخولك لمتابعة جدول كليتك."}</p>
        {mfa && <form className="login-form" onSubmit={confirmMfa}>
          <label htmlFor="campus-mfa">كود التحقق بخطوتين</label>
          <input id="campus-mfa" inputMode="numeric" autoComplete="one-time-code" required value={mfaCode} onChange={(event)=>setMfaCode(event.target.value)} placeholder="الكود من تطبيق المصادقة" dir="ltr"/>
          {message&&<p className="login-message" role="status">{message}</p>}
          <button className="login-submit" disabled={busy} type="submit">{busy ? "جارٍ التحقق…" : "تأكيد الكود"} <ArrowLeft size={16}/></button>
        </form>}
        <form className="login-form" style={mfa ? { display: "none" } : undefined} onSubmit={forgot ? sendReset : creatingFirstAdmin ? createFirstAdmin : submit}>
          {creatingFirstAdmin && <><label htmlFor="campus-name">اسم مسؤول النظام</label><input id="campus-name" required value={name} onChange={(event)=>setName(event.target.value)} placeholder="الاسم بالكامل"/> </>}
          <label htmlFor="campus-email">البريد الإلكتروني</label>
          <input id="campus-email" type="email" autoComplete="username" required value={email} onChange={(event)=>setEmail(event.target.value)} placeholder="name@example.com"/>
          {!forgot && <><label htmlFor="campus-password">كلمة المرور {creatingFirstAdmin ? "(١٢ حرفًا على الأقل)" : ""}</label>
          <div className="password-field"><input id="campus-password" type={showPassword?"text":"password"} autoComplete={creatingFirstAdmin?"new-password":"current-password"} minLength={creatingFirstAdmin?12:undefined} required value={password} onChange={(event)=>setPassword(event.target.value)} placeholder="اكتب كلمة المرور"/><button type="button" aria-label={showPassword?"إخفاء كلمة المرور":"إظهار كلمة المرور"} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></>}
          {message&&<p className="login-message" role="status">{message}</p>}
          <button className="login-submit" disabled={busy || setupReady === null} type="submit">{busy ? "جارٍ التحقق…" : forgot ? "ابعتلي رابط تغيير كلمة المرور" : creatingFirstAdmin ? "إنشاء حساب المسؤول" : setupReady ? "دخول وإعداد المسؤول" : "تسجيل الدخول"} <ArrowLeft size={16}/></button>
        </form>
        {!creatingFirstAdmin && <button type="button" className="first-admin-toggle" onClick={()=>{setForgot((value)=>!value);setMessage("");}}>{forgot ? "رجوع لتسجيل الدخول" : "نسيت كلمة المرور؟"}</button>}
        {setupReady && <button type="button" className="first-admin-toggle" onClick={()=>{setExistingAdminLogin((value)=>!value);setMessage("");}}>{creatingFirstAdmin ? "لدي حساب بالفعل — تسجيل الدخول" : "إنشاء حساب المسؤول الأول"}</button>}
        <p className="demo-note">{creatingFirstAdmin ? "الحساب الأول يُنشأ مرة واحدة من داخل صفحة الدخول، ولا توجد صفحة إعداد منفصلة." : "حسابات النظام ينشئها مسؤول النظام فقط. لا يوجد تسجيل عام للمنسقين، والطلاب يسجلون من بوابة الطالب."}</p>
        <div className="login-help">محتاج مساعدة؟ <span>تواصل مع مسؤول النظام في الكلية</span></div>
      </div>
      <footer className="login-footer"><span>© كلية حلوان التكنولوجية الدولية</span><span>منصة مَوعد</span></footer>
    </section>
  </main>;
}

