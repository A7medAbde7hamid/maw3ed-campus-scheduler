// Who hears about each workflow step.
//
// The notification is a record, not a derived count: it says who did what and
// when, and it survives the session that produced it. Recipients are the people
// whose turn is next in the approval chain, minus whoever just acted.
export type NotifyAudience = { roles: string[]; sameDepartment: boolean };

export const NOTIFY_AUDIENCE: Record<string, NotifyAudience> = {
  submit: { roles: ["department_head"], sameDepartment: true },
  department_review: { roles: ["schedule_coordinator", "system_admin"], sameDepartment: false },
  coordinator_review: { roles: ["department_head"], sameDepartment: true },
  approve: { roles: ["schedule_coordinator", "system_admin"], sameDepartment: false },
  publish: { roles: ["schedule_creator"], sameDepartment: true },
  return: { roles: ["schedule_creator"], sameDepartment: true },
};

const TITLES: Record<string, string> = {
  submit: "مواعيد بانتظار مراجعة القسم",
  department_review: "مواعيد بانتظار المراجعة العامة",
  coordinator_review: "مواعيد بانتظار الاعتماد",
  approve: "مواعيد معتمدة بانتظار النشر",
  publish: "نُشر جدولك على بوابة الطالب",
  return: "أُعيد جدولك للتعديل",
};

export function notificationFor(transition: string, count: number, actorName: string, note?: string) {
  const title = TITLES[transition] ?? "تحديث على الجدول";
  const many = count === 1 ? "موعد واحد" : `${count} مواعيد`;
  const body = transition === "return" && note ? `${actorName} أعاد ${many} للتعديل: ${note}` : `${actorName} · ${many}`;
  return { title, body };
}

export type NotifyPerson = { id: string; campus_role: string; department_id?: string | null; active?: boolean };

export function recipientsOf(people: NotifyPerson[], transition: string, departmentId: string, actorId: string): string[] {
  const audience = NOTIFY_AUDIENCE[transition];
  if (!audience) return [];
  return people
    .filter((person) => audience.roles.includes(person.campus_role))
    .filter((person) => person.active !== false)
    .filter((person) => !audience.sameDepartment || person.department_id === departmentId)
    .filter((person) => person.id !== actorId)
    .map((person) => person.id);
}

export type EmailPerson = {
  id: string;
  email?: string | null;
  campus_role: string;
  department_id?: string | null;
  group_id?: string | null;
  active?: boolean;
  display_name?: string | null;
};

// Who gets an email for a step. The roles are the same people the in-app
// notification already names; a publish also reaches the students of the groups
// it touches, because they are the ones whose timetable changed. One message per
// address, and an inactive account is never emailed.
export function emailAudience(
  people: EmailPerson[],
  transition: string,
  departmentId: string,
  actorId: string,
  groups: string[],
): { email: string; name: string | null; role: string }[] {
  const roleIds = new Set(recipientsOf(people, transition, departmentId, actorId));
  const seen = new Set<string>();
  const out: { email: string; name: string | null; role: string }[] = [];
  for (const person of people) {
    const email = (person.email ?? "").trim().toLowerCase();
    if (!email || seen.has(email) || person.active === false) continue;
    const byRole = roleIds.has(person.id);
    const studentOfGroup = transition === "publish" && person.campus_role === "student" && Boolean(person.group_id) && groups.includes(person.group_id as string);
    if (!byRole && !studentOfGroup) continue;
    seen.add(email);
    out.push({ email, name: person.display_name ?? null, role: person.campus_role });
  }
  return out;
}
