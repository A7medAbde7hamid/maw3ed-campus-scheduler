"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ShieldCheck, UserPlus } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useRemoteData } from "@/lib/use-remote-data";
import DataState from "@/components/data-state";
import PromptDialog from "@/components/prompt-dialog";
import type { CampusRole } from "@/lib/auth";
import type { ScheduleData, StudyGroup } from "@/lib/types";
import "../../login/login.css";

type Account = { id: string; name: string; email: string; campusRole: CampusRole; departmentId?: string; groupId?: string; active?: boolean; emailConfirmed?: boolean; scheduleYears?: number[] | null };
type Pending = { id: string; email: string; createdAt: string; confirmed: boolean };
const labels: Record<CampusRole, string> = { system_admin: "مسؤول النظام", department_head: "رئيس قسم", schedule_coordinator: "مسؤول الجداول العام", department_officer: "مسؤول جداول القسم", schedule_creator: "منشئ الجدول", student: "طالب" };
const selectableRoles: CampusRole[] = ["system_admin", "department_head", "schedule_coordinator", "department_officer", "schedule_creator", "student"];
const yearNames: Record<number, string> = { 1: "الأولى", 2: "الثانية", 3: "الثالثة", 4: "الرابعة" };

function parseSchedule(raw: unknown): ScheduleData | null {
  const value = raw as Partial<ScheduleData> | null;
  if (!value || !Array.isArray(value.sessions) || !Array.isArray(value.rooms) || !Array.isArray(value.departments) || !Array.isArray(value.groups)) return null;
  return { sessions: value.sessions, rooms: value.rooms, departments: value.departments, groups: value.groups, published: value.published === true, semester: value.semester ?? "", weekAnchor: value.weekAnchor };
}

export default function AccountsPage() {
  const router = useRouter(); const { data: session, isPending } = authClient.useSession();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [pending, setPending] = useState<Pending[]>([]); const [message, setMessage] = useState("");
  const [accountsError, setAccountsError] = useState(""); const [accountsLoading, setAccountsLoading] = useState(false);
  const [passwordFor, setPasswordFor] = useState<Account | null>(null); const [busyAccount, setBusyAccount] = useState(false);
  const [draft, setDraft] = useState({ name: "", email: "", password: "", campusRole: "student" as CampusRole, departmentId: "", groupId: "", scheduleYears: [] as number[] });
  const user = session?.user as { name:string; campusRole?: string } | undefined;
  const authorised = Boolean(session) && user?.campusRole === "system_admin";
  const remote = useRemoteData<ScheduleData>(authorised ? "/api/schedule" : null, parseSchedule);
  const data = remote.data;
  const departments = data?.departments ?? [];
  const groups = useMemo(() => (data?.groups ?? []).filter((group) => group.departmentId === draft.departmentId), [data, draft.departmentId]);
  useEffect(() => { if (isPending) return; if (!user) router.replace("/login"); else if (user.campusRole !== "system_admin") router.replace("/"); }, [isPending, router, session, user?.campusRole]);
  useEffect(() => { if (!data) return; setDraft((current) => { const departmentId = data.departments.some((item) => item.id === current.departmentId) ? current.departmentId : data.departments[0]?.id ?? ""; const options = data.groups.filter((group) => group.departmentId === departmentId); const groupId = options.some((group) => group.id === current.groupId) ? current.groupId : options[0]?.id ?? ""; return { ...current, departmentId, groupId }; }); }, [data]);
  async function loadAccounts() {
    setAccountsLoading(true); setAccountsError("");
    try { const response = await fetch("/api/admin/accounts"); if (!response.ok) throw new Error("failed"); const list = await response.json(); setAccounts(Array.isArray(list) ? list : []); }
    catch { setAccountsError("تعذر تحميل قائمة الحسابات الحالية."); }
    finally { setAccountsLoading(false); }
    try { const response = await fetch("/api/admin/pending"); if (!response.ok) return; const result = await response.json(); setPending(Array.isArray(result.pending) ? result.pending : []); }
    catch { /* the pending list is a helper, not a blocker */ }
  }
  async function resolveEmail(id: string, mode: "resend" | "confirm") {
    setBusyAccount(true);
    try {
      const response = await fetch("/api/admin/accounts", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, ...(mode === "resend" ? { resendConfirmation: true } : { confirmEmail: true }) }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error ?? "تعذر تنفيذ الطلب."); return; }
      if (mode === "confirm") { setAccounts((current) => current.map((item) => item.id === id ? { ...item, emailConfirmed: true } : item)); setPending((current) => current.map((item) => item.id === id ? { ...item, confirmed: true } : item)); }
      setMessage(mode === "resend" ? "تم إرسال رسالة تأكيد جديدة إلى البريد." : "تم تأكيد البريد. الطالب يقدر يدخل ويكمّل كود القيد.");
    } finally { setBusyAccount(false); }
  }
  useEffect(() => { if (authorised) void loadAccounts(); }, [authorised]);
  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (remote.status !== "ready" || !data) { setMessage("انتظر تحميل الأقسام والمجموعات قبل إنشاء حساب."); return; }
    if (!draft.departmentId || (draft.campusRole === "student" && !draft.groupId)) { setMessage("اختر القسم والمجموعة الدراسية أولًا."); return; }
    setMessage("جارٍ إنشاء الحساب…");
    const response = await fetch("/api/admin/accounts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...draft, scheduleYears: draft.campusRole === "schedule_creator" ? draft.scheduleYears : undefined }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { setMessage(result.error ?? "تعذر إنشاء الحساب."); return; }
    setAccounts((current) => [...current, result.user]);
    setDraft({ ...draft, name: "", email: "", password: "", scheduleYears: [], groupId: data.groups.find((group) => group.departmentId === draft.departmentId)?.id ?? "" });
    setMessage("تم إنشاء الحساب. أرسل بيانات الدخول للموظف أو الطالب بطريقة آمنة.");
  }
  async function update(account: Account, change: { active?: boolean; password?: string }) {
    const response = await fetch("/api/admin/accounts", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: account.id, ...change }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { setMessage(result.error ?? "تعذر التحديث."); return; }
    if (change.active !== undefined) setAccounts((current) => current.map((item) => item.id === account.id ? { ...item, active: change.active } : item));
    setMessage(change.password ? "تم تغيير كلمة المرور." : "تم تحديث الحساب.");
  }
  if (isPending || !session) return <main className="auth-loading">جارٍ التحقق من الصلاحية…</main>;
  const optionsReady = remote.status === "ready" && departments.length > 0;
  return <main className="login-page" dir="rtl"><section className="login-story"><div className="login-brand"><span className="login-brand-mark"><ShieldCheck size={20}/></span><strong>مَوعد</strong><span>MAW3ED</span></div><div className="story-copy"><span className="story-kicker"><i/> إدارة حسابات الكلية</span><h1>الأدوار<br/><em>واضحة للجميع.</em></h1><p>أنشئ حسابات مسؤولي الجداول ورؤساء الأقسام والطلاب، واربط كل حساب بقسمه أو مجموعته الدراسية.</p></div><div className="story-foot"><a href="/" style={{color:"inherit"}}>الرئيسية ←</a><a href="/admin/review" style={{color:"inherit"}}>مراجعة الجداول ←</a><a href="/admin/rooms" style={{color:"inherit"}}>إدارة القاعات ←</a><a href="/admin/creators" style={{color:"inherit"}}>سنوات منشئي الجداول ←</a><a href="/admin/history" style={{color:"inherit"}}>سجل نسخ الجدول ←</a></div></section><section className="login-side"><div className="login-card" style={{width:"min(100%,560px)"}}><div className="login-card-heading"><div className="login-symbol"><UserPlus size={19}/></div><span>إضافة حساب جامعي</span></div><h2>حساب جديد</h2><p className="login-lede">حسابات فردية بكلمات مرور مؤقتة، ينشئها مسؤول النظام فقط. الأدوار: مسؤول النظام (يرى كل شيء)، رئيس قسم (يعتمد جداول قسمه)، مسؤول جدول (يدخل جداول قسمه)، طالب.</p>{(remote.status==="loading"||remote.status==="idle")&&<DataState tone="loading" message="جارٍ تحميل الأقسام والمجموعات…"/>}{remote.status==="error"&&<DataState tone="error" message="تعذر تحميل الأقسام والمجموعات، وإنشاء الحسابات متوقف حتى يكتمل التحميل." onRetry={remote.reload}/>}{remote.status==="ready"&&!departments.length&&<DataState tone="error" message="لا توجد أقسام مسجلة في الجدول، ولا يمكن إنشاء حساب بدون قسم." onRetry={remote.reload}/>}<form className="login-form" onSubmit={create}><label>اسم المستخدم</label><input required aria-label="اسم المستخدم" autoComplete="off" maxLength={120} value={draft.name} onChange={(e)=>setDraft({...draft,name:e.target.value})}/><label>البريد الجامعي</label><input required aria-label="البريد الجامعي" type="email" autoComplete="off" value={draft.email} onChange={(e)=>setDraft({...draft,email:e.target.value})}/><label>كلمة المرور الأولية (١٢ حرفًا على الأقل)</label><input required aria-label="كلمة المرور الأولية" minLength={12} type="password" autoComplete="new-password" value={draft.password} onChange={(e)=>setDraft({...draft,password:e.target.value})}/><label>الصلاحية</label><select value={draft.campusRole} onChange={(e)=>setDraft({...draft,campusRole:e.target.value as CampusRole})}>{selectableRoles.map((value)=><option key={value} value={value}>{labels[value]}</option>)}</select>{["department_head","schedule_coordinator","department_officer","schedule_creator"].includes(draft.campusRole)&&<><label>القسم</label><select value={draft.departmentId} onChange={(e)=>setDraft({...draft,departmentId:e.target.value})} disabled={!optionsReady}>{departments.map((department)=><option key={department.id} value={department.id}>{department.name}</option>)}</select></>}{draft.campusRole==="schedule_creator"&&<><label>السنوات المسندة لمنشئ الجدول</label><div style={{display:"flex",gap:14,flexWrap:"wrap",padding:"4px 0"}}>{[1,2,3,4].map((year)=><label key={year} style={{display:"flex",alignItems:"center",gap:6}}><input type="checkbox" checked={draft.scheduleYears.includes(year)} onChange={(e)=>setDraft({...draft,scheduleYears:e.target.checked?[...draft.scheduleYears,year].sort((a,b)=>a-b):draft.scheduleYears.filter((item)=>item!==year)})}/> {yearNames[year]}</label>)}</div><p style={{color:"#718078",margin:"0 0 6px",fontSize:12}}>أي مجموعة سنوات: سنة واحدة، أو كل الأربع، أو توزيع غير متساوٍ. يمكن تعديلها لاحقًا.</p></>}{draft.campusRole==="student"&&<><label>القسم</label><select value={draft.departmentId} onChange={(e)=>{const departmentId=e.target.value;setDraft({...draft,departmentId,groupId:data?.groups.find((group)=>group.departmentId===departmentId)?.id??""})}} disabled={!optionsReady}>{departments.map((department)=><option key={department.id} value={department.id}>{department.name}</option>)}</select><label>المجموعة</label><select value={draft.groupId} onChange={(e)=>setDraft({...draft,groupId:e.target.value})} disabled={!optionsReady||!groups.length}>{groups.length?groups.map((group:StudyGroup)=><option key={group.id} value={group.id}>{group.label}</option>):<option value="">لا توجد مجموعات لهذا القسم</option>}</select></>}{message&&<p className="login-message" role="status">{message}</p>}<button className="login-submit" type="submit" disabled={!optionsReady}>إنشاء الحساب <ArrowRight size={16}/></button></form><div style={{marginTop:20,borderTop:"1px solid #edf0ed",paddingTop:14,fontSize:12}}><strong>الحسابات ({accounts.length})</strong>{accountsLoading&&<DataState tone="loading" message="جارٍ تحميل الحسابات…"/>}{accountsError&&<DataState tone="error" message={accountsError} onRetry={loadAccounts}/>}{!accountsLoading&&!accountsError&&!accounts.length&&<p style={{color:"#718078",margin:"9px 0"}}>لا توجد حسابات بعد.</p>}{accounts.map((account)=><div key={account.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,margin:"9px 0",color:"#67736d",flexWrap:"wrap"}}><span>{account.name} · {labels[account.campusRole]}{account.departmentId?` · ${departments.find((d)=>d.id===account.departmentId)?.short??account.departmentId}`:""}{account.campusRole==="schedule_creator"&&account.scheduleYears?.length?` · سنوات ${account.scheduleYears.map((year)=>yearNames[year]??year).join("، ")}`:""} · <b style={{color:account.active===false?"#b42318":"#067647"}}>{account.active===false?"معطّل":"نشط"}</b>{account.emailConfirmed===false&&<> · <b style={{color:"#b54708"}}>بريد غير مؤكد</b></>}</span><span dir="ltr">{account.email}</span><span style={{display:"inline-flex",gap:6}}>{account.emailConfirmed===false&&<><button type="button" onClick={()=>resolveEmail(account.id,"resend")}>إعادة إرسال التأكيد</button><button type="button" onClick={()=>resolveEmail(account.id,"confirm")}>تأكيد البريد يدويًا</button></>}<button type="button" onClick={()=>update(account,{active:account.active===false})}>{account.active===false?"تفعيل":"تعطيل"}</button><button type="button" onClick={()=>setPasswordFor(account)}>كلمة مرور جديدة</button></span></div>)}</div><div style={{marginTop:20,borderTop:"1px solid #edf0ed",paddingTop:14,fontSize:12}}><strong>تسجيلات لم تكتمل ({pending.length})</strong><p style={{color:"#718078",margin:"6px 0"}}>حسابات سجّلت نفسها ولم تُنشئ ملفًا بعد، غالبًا لأن رسالة تأكيد البريد لم تصل. أكّد البريد يدويًا بعد التحقق من هوية الطالب، وبعدها يدخل ويكمّل كود القيد.</p>{!pending.length&&<p style={{color:"#718078",margin:"9px 0"}}>لا توجد تسجيلات معلقة.</p>}{pending.map((item)=><div key={item.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,margin:"9px 0",color:"#67736d",flexWrap:"wrap"}}><span dir="ltr">{item.email}</span><span>{new Date(item.createdAt).toLocaleDateString("ar-EG")} · <b style={{color:item.confirmed?"#067647":"#b54708"}}>{item.confirmed?"البريد مؤكد، بانتظار كود القيد":"بانتظار تأكيد البريد"}</b></span><span style={{display:"inline-flex",gap:6}}><button type="button" onClick={()=>resolveEmail(item.id,"resend")}>إعادة إرسال التأكيد</button><button type="button" onClick={()=>resolveEmail(item.id,"confirm")}>تأكيد البريد يدويًا</button></span></div>)}</div><button className="login-help" onClick={()=>authClient.signOut().then(()=>router.replace("/login"))}>تسجيل الخروج</button></div></section><PromptDialog open={passwordFor !== null} title={`كلمة مرور جديدة${passwordFor ? ` · ${passwordFor.name}` : ""}`} label="كلمة المرور الجديدة" hint="١٢ حرفًا على الأقل و١٢٨ كحد أقصى. سلّمها لصاحب الحساب بطريقة آمنة، ولن تظهر مرة أخرى." inputType="password" minLength={12} maxLength={128} confirmLabel="حفظ كلمة المرور" busy={busyAccount} onCancel={()=>setPasswordFor(null)} onConfirm={async (value)=>{const account = passwordFor; if(!account) return; setBusyAccount(true); await update(account,{password:value}); setBusyAccount(false); setPasswordFor(null);}}/></main>;
}
