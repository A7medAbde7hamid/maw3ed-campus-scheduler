"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ShieldCheck, UserPlus } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { demoData } from "@/lib/demo-data";
import type { CampusRole } from "@/lib/auth";
import type { StudyGroup } from "@/lib/types";
import "../../login/login.css";

type Account = { id: string; name: string; email: string; campusRole: CampusRole; departmentId?: string; groupId?: string; active?: boolean };
const labels: Record<CampusRole, string> = { system_admin: "مسؤول النظام", department_head: "رئيس قسم", schedule_coordinator: "مسؤول جدول", student: "طالب" };

export default function AccountsPage() {
  const router = useRouter(); const { data: session, isPending } = authClient.useSession();
  const [accounts, setAccounts] = useState<Account[]>([]); const [message, setMessage] = useState("");
  const [draft, setDraft] = useState({ name: "", email: "", password: "", campusRole: "student" as CampusRole, departmentId: "ai", groupId: "ai-y1" });
  const groups = useMemo(() => demoData.groups.filter((group) => group.departmentId === draft.departmentId), [draft.departmentId]);
  useEffect(() => { if (isPending) return; const user = session?.user as { name:string; campusRole?: string } | undefined; if (!user) router.replace("/login"); else if (user.campusRole !== "system_admin") router.replace("/"); }, [isPending, router, session]);
  useEffect(() => { fetch("/api/admin/accounts").then((response) => response.ok ? response.json() : []).then(setAccounts).catch(() => undefined); }, []);
  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage("جارٍ إنشاء الحساب…");
    const response = await fetch("/api/admin/accounts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { setMessage(result.error ?? "تعذر إنشاء الحساب."); return; }
    setAccounts((current) => [...current, result.user]); setDraft({ ...draft, name: "", email: "", password: "", groupId: demoData.groups.find((group) => group.departmentId === draft.departmentId)?.id ?? "ai-y1" }); setMessage("تم إنشاء الحساب. أرسل بيانات الدخول للموظف أو الطالب بطريقة آمنة.");
  }
  async function update(account: Account, change: { active?: boolean; password?: string }) {
    const response = await fetch("/api/admin/accounts", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: account.id, ...change }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { setMessage(result.error ?? "تعذر التحديث."); return; }
    if (change.active !== undefined) setAccounts((current) => current.map((item) => item.id === account.id ? { ...item, active: change.active } : item));
    setMessage(change.password ? "تم تغيير كلمة المرور." : "تم تحديث الحساب.");
  }
  if (isPending || !session) return <main className="auth-loading">جارٍ التحقق من الصلاحية…</main>;
  return <main className="login-page" dir="rtl"><section className="login-story"><div className="login-brand"><span className="login-brand-mark"><ShieldCheck size={20}/></span><strong>مَوعد</strong><span>MAW3ED</span></div><div className="story-copy"><span className="story-kicker"><i/> إدارة حسابات الكلية</span><h1>الأدوار<br/><em>واضحة للجميع.</em></h1><p>أنشئ حسابات مسؤولي الجداول ورؤساء الأقسام والطلاب، واربط كل حساب بقسمه أو مجموعته الدراسية.</p></div><div className="story-foot"><a href="/" style={{color:"inherit"}}>الرئيسية ←</a><a href="/admin/review" style={{color:"inherit"}}>مراجعة الجداول ←</a><a href="/admin/rooms" style={{color:"inherit"}}>إدارة القاعات ←</a></div></section><section className="login-side"><div className="login-card" style={{width:"min(100%,560px)"}}><div className="login-card-heading"><div className="login-symbol"><UserPlus size={19}/></div><span>إضافة حساب جامعي</span></div><h2>حساب جديد</h2><p className="login-lede">حسابات فردية بكلمات مرور مؤقتة، ينشئها مسؤول النظام فقط. الأدوار: مسؤول النظام (يرى كل شيء)، رئيس قسم (يعتمد جداول قسمه)، مسؤول جدول (يدخل جداول قسمه)، طالب.</p><form className="login-form" onSubmit={create}><label>اسم المستخدم</label><input required aria-label="اسم المستخدم" autoComplete="off" maxLength={120} value={draft.name} onChange={(e)=>setDraft({...draft,name:e.target.value})}/><label>البريد الجامعي</label><input required aria-label="البريد الجامعي" type="email" autoComplete="off" value={draft.email} onChange={(e)=>setDraft({...draft,email:e.target.value})}/><label>كلمة المرور الأولية (١٢ حرفًا على الأقل)</label><input required aria-label="كلمة المرور الأولية" minLength={12} type="password" autoComplete="new-password" value={draft.password} onChange={(e)=>setDraft({...draft,password:e.target.value})}/><label>الصلاحية</label><select value={draft.campusRole} onChange={(e)=>setDraft({...draft,campusRole:e.target.value as CampusRole})}>{Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>{["department_head","schedule_coordinator"].includes(draft.campusRole)&&<><label>القسم</label><select value={draft.departmentId} onChange={(e)=>setDraft({...draft,departmentId:e.target.value})}>{demoData.departments.map((department)=><option key={department.id} value={department.id}>{department.name}</option>)}</select></>}{draft.campusRole==="student"&&<><label>القسم</label><select value={draft.departmentId} onChange={(e)=>{const departmentId=e.target.value;setDraft({...draft,departmentId,groupId:demoData.groups.find((group)=>group.departmentId===departmentId)?.id??""})}}>{demoData.departments.map((department)=><option key={department.id} value={department.id}>{department.name}</option>)}</select><label>المجموعة</label><select value={draft.groupId} onChange={(e)=>setDraft({...draft,groupId:e.target.value})}>{groups.map((group:StudyGroup)=><option key={group.id} value={group.id}>{group.label}</option>)}</select></>}{message&&<p className="login-message" role="status">{message}</p>}<button className="login-submit" type="submit">إنشاء الحساب <ArrowRight size={16}/></button></form><div style={{marginTop:20,borderTop:"1px solid #edf0ed",paddingTop:14,fontSize:12}}><strong>الحسابات ({accounts.length})</strong>{accounts.map((account)=><div key={account.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,margin:"9px 0",color:"#67736d",flexWrap:"wrap"}}><span>{account.name} · {labels[account.campusRole]}{account.departmentId?` · ${demoData.departments.find((d)=>d.id===account.departmentId)?.short??account.departmentId}`:""} · <b style={{color:account.active===false?"#b42318":"#067647"}}>{account.active===false?"معطّل":"نشط"}</b></span><span dir="ltr">{account.email}</span><span style={{display:"inline-flex",gap:6}}><button type="button" onClick={()=>update(account,{active:account.active===false})}>{account.active===false?"تفعيل":"تعطيل"}</button><button type="button" onClick={()=>{const pw=window.prompt("كلمة مرور جديدة (١٢ حرفًا على الأقل)");if(pw)void update(account,{password:pw});}}>كلمة مرور جديدة</button></span></div>)}</div><button className="login-help" onClick={()=>authClient.signOut().then(()=>router.replace("/login"))}>تسجيل الخروج</button></div></section></main>;
}
