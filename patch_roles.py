import re

# ---------- 1. session status unions ----------
old_status = '"draft" | "submitted" | "approved" | "published"; submittedBy?: string; approvedBy?: string; note?: string;'
new_status = '"draft" | "submitted" | "department_reviewed" | "coordinator_reviewed" | "approved" | "published"; submittedBy?: string; departmentReviewedBy?: string; coordinatorReviewedBy?: string; approvedBy?: string; note?: string;'
for path in ['supabase/functions/campus-api/baseline.ts', 'lib/types.ts']:
    s = open(path, encoding='utf-8').read()
    if old_status in s:
        s = s.replace(old_status, new_status, 1)
        open(path, 'w', encoding='utf-8').write(s)
        print('status union updated', path)
    else:
        print('status pattern MISSING', path)

# ---------- 2. profile carries the years ----------
p = 'supabase/functions/campus-api/auth.ts'
s = open(p, encoding='utf-8').read()
old = 'export type Profile = { id: string; email: string; display_name: string; campus_role: Role; department_id: string | null; group_id: string | null; active: boolean };'
new = 'export type Profile = { id: string; email: string; display_name: string; campus_role: Role; department_id: string | null; group_id: string | null; active: boolean; schedule_years?: number[] | null };'
assert old in s, 'Profile type'
s = s.replace(old, new, 1)
old = 'admin.from("campus_profiles").select("id,email,display_name,campus_role,department_id,group_id,active")'
new = 'admin.from("campus_profiles").select("id,email,display_name,campus_role,department_id,group_id,active,schedule_years")'
assert old in s, 'getProfile select'
s = s.replace(old, new, 1)
open(p, 'w', encoding='utf-8').write(s)
print('profile type + select updated')

# ---------- 3. router: imports ----------
p = 'supabase/functions/campus-api/router.ts'
s = open(p, encoding='utf-8').read()
old = 'import { ONLINE_ROOM_ID, findIssues, findWarnings, maintenanceMatch, readSchedule, roomClosedFor, rosterName, saveSchedule, validateSchedule } from "./schedule-model.ts";'
new = old + '\nimport { TRANSITIONS, canEditSchedule, stageAfter, transitionAllowed } from "./permissions.ts";\nimport type { Stage, Transition } from "./permissions.ts";'
assert old in s, 'router imports'
s = s.replace(old, new, 1)

# ---------- 4. schedule-save: scoped editing for officer and creator ----------
old = '''    if (!hasRole(profile, "system_admin", "schedule_coordinator")) return reply({ error: "ليس لديك صلاحية تعديل الجداول." }, 403);'''
new = '''    if (!canEditSchedule({ role: profile.campus_role, sameDepartment: true, coversYear: true }).allowed) return reply({ error: "ليس لديك صلاحية تعديل الجداول." }, 403);'''
assert old in s, 'save guard'
s = s.replace(old, new, 1)

old = '''    if (profile.campus_role === "schedule_coordinator") {
      const dept = profile.department_id;
      if (!dept) return reply({ error: "حسابك غير مرتبط بقسم." }, 403);
      // Coordinators may only change sessions of their own department; rooms, groups and maintenance come from the server.
      const theirs = current.schedule.sessions.filter((item) => item.departmentId !== dept);
      const attemptedOthers = body.sessions.filter((item: any) => item.departmentId !== dept);
      if (JSON.stringify(theirs) !== JSON.stringify(attemptedOthers)) return reply({ error: "يمكنك تعديل جدول قسمك فقط." }, 403);'''
new = '''    if (profile.campus_role !== "system_admin") {
      const dept = profile.department_id;
      if (!dept) return reply({ error: "حسابك غير مرتبط بقسم." }, 403);
      // Everyone below the system admin edits inside his own department only, and a
      // creator only inside the years the department officer gave him. Rooms, groups
      // and maintenance always come from the server.
      const years = profile.campus_role === "schedule_creator" ? (profile.schedule_years ?? []) : null;
      const groupYear = new Map(current.schedule.groups.map((group) => [group.id, group.year]));
      const inScope = (item: any) => item.departmentId === dept && (years === null || years.includes(groupYear.get(item.groupId) ?? -1));
      const theirs = current.schedule.sessions.filter((item) => !inScope(item));
      const attemptedOthers = body.sessions.filter((item: any) => !inScope(item));
      if (JSON.stringify(theirs) !== JSON.stringify(attemptedOthers)) return reply({ error: years === null ? "يمكنك تعديل جدول قسمك فقط." : "يمكنك تعديل المواعيد داخل سنواتك المسندة فقط." }, 403);'''
assert old in s, 'save scope head'
s = s.replace(old, new, 1)

old = '''      const mine = body.sessions.filter((item: any) => item.departmentId === dept).map((item: any) => {'''
new = '''      const mine = body.sessions.filter((item: any) => inScope(item)).map((item: any) => {'''
assert old in s, 'save mine'
s = s.replace(old, new, 1)
old = '''        if (old && old.departmentId === dept && strip(old) === strip(item)) return old;'''
new = '''        if (old && inScope(old) && strip(old) === strip(item)) return old;'''
assert old in s, 'save unchanged'
s = s.replace(old, new, 1)
old = '''      if (current.schedule.sessions.filter((item: any) => item.departmentId === dept).length !== mine.length) changed = true;'''
new = '''      if (current.schedule.sessions.filter((item: any) => inScope(item)).length !== mine.length) changed = true;'''
assert old in s, 'save count'
s = s.replace(old, new, 1)

open(p, 'w', encoding='utf-8').write(s)
print('save branch scoped')
