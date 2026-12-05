"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, LogOut, RotateCcw, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useRemoteData } from "@/lib/use-remote-data";
import DataState from "@/components/data-state";
import PromptDialog from "@/components/prompt-dialog";
import { transitionAllowed } from "@/lib/permissions";
import { reviewSteps } from "@/lib/review-steps";
import type { ScheduleRole, Stage, Transition } from "@/lib/permissions";
import type { ScheduleData } from "@/lib/types";
import "./review.css";

const days = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

// Each reviewer sees the step his role may actually perform on that session; the
// pass-through steps let a department head or the system admin move work along
// when nobody acts, and the general officer's last step publishes what the head
// approved. The list itself lives in lib/review-steps.ts so it can be tested.
const reviewerRoles: ScheduleRole[] = ["department_head", "department_officer", "schedule_coordinator"];

function parseSchedule(raw: unknown): ScheduleData | null {
  const value = raw as Partial<ScheduleData> | null;
  if (!value || !Array.isArray(value.sessions) || !Array.isArray(value.rooms) || !Array.isArray(value.departments) || !Array.isArray(value.groups)) return null;
  return {
    sessions: value.sessions,
    rooms: value.rooms,
    departments: value.departments,
    groups: value.groups,
    semester: value.semester ?? "",
    weekAnchor: value.weekAnchor,
  };
}

export default function ApprovalsPage() {
  const router = useRouter(); const { data: session, isPending } = authClient.useSession();
  const [message, setMessage] = useState("");
  const [returnFor, setReturnFor] = useState<string | null>(null);
  const [busyDecision, setBusyDecision] = useState(false);
  const user = session?.user as { name: string; campusRole?: string; departmentId?: string } | undefined;
  const role = user?.campusRole as ScheduleRole | undefined;
  const authorised = Boolean(session) && !!role && reviewerRoles.includes(role);
  const remote = useRemoteData<ScheduleData>(authorised ? "/api/schedule" : null, parseSchedule);
  const data = remote.data;
  useEffect(() => { if (isPending) return; if (!session) router.replace("/login"); else if (!authorised) router.replace(role === "system_admin" ? "/admin/review" : "/"); }, [isPending, router, session, authorised, role]);
  async function decide(action: Transition, id: string | string[], note = "يرجى مراجعة الجدول وإعادة إرساله.") {
    const ids = Array.isArray(id) ? id : [id];
    setBusyDecision(true);
    try {
      const response = await fetch("/api/schedule", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, sessionIds: ids, note }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error ?? "تعذر تنفيذ القرار."); return; }
      setMessage(action === "approve" ? "تم اعتماد الموعد." : action === "publish" ? "نُشر الموعد وأصبح ظاهرًا للطلاب." : action === "return" ? "أُعيد الموعد لمنشئ الجدول للتعديل." : "تم تنفيذ المراجعة.");
      await remote.reload();
    } catch { setMessage("تعذر تنفيذ القرار. تحقق من الاتصال ثم حاول مرة أخرى."); }
    finally { setBusyDecision(false); }
  }
  if (isPending || !session || !authorised) return <main className="auth-loading">جارٍ التحقق من صلاحية الاعتماد…</main>;
  if (remote.status === "loading" || remote.status === "idle" || !data) return <main className="auth-loading"><DataState tone={remote.status === "error" ? "error" : "loading"} message={remote.status === "error" ? "تعذر تحميل طلبات الاعتماد. تأكد من اتصالك ثم حاول مرة أخرى." : "جارٍ تحميل طلبات الاعتماد…"} onRetry={remote.status === "error" ? remote.reload : undefined}/></main>;
  const department = data.departments.find((item) => item.id === user?.departmentId);
  // Approval delegation: a head can name a colleague to approve while he is away.
  const [delegations, setDelegations] = useState<{ id: string; startsOn: string; endsOn: string; active: boolean; delegate: string; delegator: string; note?: string | null }[]>([]);
  const [delegationDraft, setDelegationDraft] = useState({ delegateEmail: "", startsOn: "", endsOn: "", note: "" });
  const [delegationMessage, setDelegationMessage] = useState("");
  const [delegationBusy, setDelegationBusy] = useState(false);
  const canDelegate = role === "department_head" || role === "system_admin";
  useEffect(() => {
    if (!canDelegate) return;
    fetch("/api/delegations", { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).then((result) => { if (result?.delegations) setDelegations(result.delegations); }).catch(() => undefined);
  }, [canDelegate]);
  async function sendDelegation(body: Record<string, unknown>, done: string) {
    setDelegationBusy(true);
    const response = await fetch("/api/delegations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    setDelegationBusy(false);
    if (!response.ok) { setDelegationMessage(result.error ?? "تعذر تنفيذ الطلب."); return false; }
    setDelegationMessage(done);
    const refreshed = await fetch("/api/delegations", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (refreshed?.delegations) setDelegations(refreshed.delegations);
    return true;
  }
  const can = (item: ScheduleData["sessions"][number], transition: Transition) => transitionAllowed(
    { role: role as ScheduleRole, sameDepartment: item.departmentId === user?.departmentId, coversYear: true },
    transition,
    (item.status ?? "draft") as Stage,
  ).allowed;
  const waiting = data.sessions.filter((item) => reviewSteps.some((step) => can(item, step.transition)) || can(item, "return"));
  const actionsFor = (item: ScheduleData["sessions"][number]) => reviewSteps.filter((step) => can(item, step.transition));
  // The bulk button must act on the items that actually allow that step, and it
  // asks first: approving a whole department in one click is worth a confirmation.
  const bulkStep = waiting.length ? actionsFor(waiting[0])[0] : undefined;
  const bulkTargets = bulkStep ? waiting.filter((item) => can(item, bulkStep.transition)) : [];
  return <main className="review-shell" dir="rtl"><header><a href="/" className="review-brand"><CalendarDaysIcon/><b>مَوعد</b></a><span>مراجعة جداول {department?.name ?? "القسم"}</span><button onClick={()=>authClient.signOut().then(()=>router.replace("/login"))}><LogOut size={16}/> خروج</button></header><section className="review-intro"><span>{role === "department_head" ? "اعتماد رئيس القسم" : role === "department_officer" ? "مراجعة مسؤول القسم" : "المراجعة العامة"}</span><h1>كل جدول يمر على صاحبه.</h1><p>راجع تفاصيل الوقت والمكان والمجموعة، ثم نفّذ خطوتك: مراجعة، أو اعتماد، أو نشر للطلاب، أو إعادة للتعديل.</p></section>{message&&<p className="review-message">{message}</p>}<section className="review-list"><div className="review-list-head"><h2>طلبات بانتظارك</h2><span>{waiting.length} موعد</span>{bulkTargets.length>1&&<button className="review-approve" disabled={busyDecision} onClick={()=>{if(!bulkStep)return;if(!window.confirm(`تنفيذ «${bulkStep.label}» على ${bulkTargets.length} موعدًا الآن؟\n\nيمكن الرجوع عن أي خطوة من سجل التعديلات.`))return;void decide(bulkStep.transition,bulkTargets.map((p)=>p.id));}}><Check size={15}/> {bulkStep?.label} لـ {bulkTargets.length}</button>}</div>{waiting.length?waiting.map((item)=><article key={item.id}><div className="review-class"><strong>{item.title}</strong><span>{item.course} · {data.groups.find((group)=>group.id===item.groupId)?.label}</span><small>{days[item.day]} · {item.start}:00 – {item.end}:00 · {data.rooms.find((room)=>room.id===item.roomId)?.name}</small></div><div className="review-instructor">{item.instructor}<small>{item.status === "draft" ? "مسودة" : item.status === "submitted" ? "بانتظار مراجعة القسم" : item.status === "department_reviewed" ? "بانتظار المراجعة العامة" : item.status === "coordinator_reviewed" ? "بانتظار اعتماد رئيس القسم" : item.status === "approved" ? "معتمد" : "منشور"}{item.submittedBy ? ` · أرسله ${item.submittedBy}` : ""}</small></div><div className="review-actions">{actionsFor(item).map((step)=><button key={step.transition} className="review-approve" disabled={busyDecision} onClick={()=>decide(step.transition,item.id)}><Check size={15}/> {step.label}</button>)}{can(item,"return")&&<button className="review-return" onClick={()=>setReturnFor(item.id)}><RotateCcw size={15}/> إعادة للتعديل</button>}</div></article>):<div className="review-empty"><ShieldCheck size={26}/><b>لا توجد طلبات جديدة</b><span>ستظهر هنا الجداول التي تنتظر خطوتك.</span></div>}</section>{canDelegate&&<section className="review-list"><div className="review-list-head"><h2>تفويض الاعتماد</h2><span>{delegations.filter((row)=>row.active).length} تفويض ساري</span></div>
      <article><form onSubmit={async (event)=>{event.preventDefault();if(await sendDelegation(delegationDraft,"حُفظ التفويض."))setDelegationDraft({delegateEmail:"",startsOn:"",endsOn:"",note:""});}} style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"flex-end",padding:"4px 0"}}>
        <label style={{flex:"1 1 220px"}}>بريد المفوَّض<input type="email" required value={delegationDraft.delegateEmail} onChange={(event)=>setDelegationDraft({...delegationDraft,delegateEmail:event.target.value})} placeholder="name@college.edu.eg"/></label>
        <label style={{flex:"0 0 150px"}}>من<input type="date" required value={delegationDraft.startsOn} onChange={(event)=>setDelegationDraft({...delegationDraft,startsOn:event.target.value})}/></label>
        <label style={{flex:"0 0 150px"}}>إلى<input type="date" required value={delegationDraft.endsOn} onChange={(event)=>setDelegationDraft({...delegationDraft,endsOn:event.target.value})}/></label>
        <label style={{flex:"1 1 180px"}}>سبب (اختياري)<input maxLength={200} value={delegationDraft.note} onChange={(event)=>setDelegationDraft({...delegationDraft,note:event.target.value})} placeholder="سفر / إجازة"/></label>
        <button className="review-approve" type="submit" disabled={delegationBusy}>{delegationBusy?"جارٍ الحفظ…":"تفويض الاعتماد"}</button>
      </form><p style={{fontSize:10,color:"#8a909b",margin:"6px 0 0"}}>المفوَّض لازم يكون في نفس القسم. التفويض يعطي خطوة الاعتماد فقط، وينتهي تلقائيًا في تاريخ النهاية، ويُسجَّل في سجل التعديلات.</p></article>
      {delegations.map((row)=><article key={row.id}><div className="review-class"><strong>{row.delegate}</strong><span>{row.startsOn} → {row.endsOn}{row.active?"":" · ملغى"}{row.note?` · ${row.note}`:""}</span></div><div className="review-actions">{row.active&&<button className="review-return" disabled={delegationBusy} onClick={()=>{if(window.confirm(`إلغاء تفويض ${row.delegate}؟`))void sendDelegation({action:"cancel",id:row.id},"أُلغي التفويض.");}}><RotateCcw size={15}/> إلغاء</button>}</div></article>)}
      {delegationMessage&&<p className="review-message" role="status">{delegationMessage}</p>}
    </section>}<footer className="review-footer">كل خطوة محصورة بصلاحية دورك، والخادم يعيد التحقق منها قبل التنفيذ.</footer><PromptDialog open={returnFor !== null} title="إعادة الموعد للتعديل" label="سبب الإعادة" hint="يوصل هذا النص لمنشئ الجدول، فاكتب ما يحتاج تعديله تحديدًا (٣٠٠ حرف كحد أقصى)." initialValue="يرجى مراجعة الجدول وإعادة إرساله." maxLength={300} multiline confirmLabel="إعادة للتعديل" busy={busyDecision} onCancel={()=>setReturnFor(null)} onConfirm={(note)=>{const id = returnFor; setReturnFor(null); if (id) void decide("return", id, note);}}/></main>;
}

function CalendarDaysIcon(){return <span className="review-mark"><Check size={18}/></span>}
