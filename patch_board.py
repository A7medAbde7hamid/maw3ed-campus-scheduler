p = 'app/page.tsx'
s = open(p, encoding='utf-8').read()

# 1. the department scope now covers the two new roles
old = 'const scopeDept = currentUser?.campusRole === "schedule_coordinator" ? currentUser.departmentId : undefined;'
new = 'const scopeDept = ["schedule_coordinator", "department_officer", "schedule_creator"].includes(currentUser?.campusRole ?? "") ? currentUser?.departmentId : undefined;'
assert old in s, 'scopeDept'
s = s.replace(old, new, 1)

# 2. the user type carries the years
old = 'const currentUser = authSession?.user as { name:string; campusRole?: string; departmentId?: string; groupId?: string } | undefined;'
new = 'const currentUser = authSession?.user as { name:string; campusRole?: string; departmentId?: string; groupId?: string; scheduleYears?: number[] } | undefined;'
assert old in s, 'currentUser type'
s = s.replace(old, new, 1)

# 3. who may edit a row comes from the shared rules, not from a hardcoded role list
old = 'const canEdit=(s:Session)=>currentUser?.campusRole==="system_admin"||(currentUser?.campusRole==="schedule_coordinator"&&s.departmentId===currentUser.departmentId);'
new = 'const canEdit=(s:Session)=>canEditSchedule({role:(currentUser?.campusRole ?? "student") as ScheduleRole,sameDepartment:s.departmentId===currentUser?.departmentId,coversYear:!(currentUser?.scheduleYears?.length)||(currentUser?.scheduleYears??[]).includes(data.groups.find((g)=>g.id===s.groupId)?.year??-1)}).allowed;'
assert old in s, 'canEdit'
s = s.replace(old, new, 1)

# 4. submitting only sends the sessions this person actually covers
old = 'const ids = data.sessions.filter((item) => item.departmentId === currentUser?.departmentId && item.status === "draft").map((item) => item.id);'
new = 'const years = currentUser?.scheduleYears ?? [];\n    const mine = (item: Session) => item.departmentId === currentUser?.departmentId && (!years.length || years.includes(data.groups.find((group) => group.id === item.groupId)?.year ?? -1));\n    const ids = data.sessions.filter((item) => mine(item) && item.status === "draft").map((item) => item.id);'
assert old in s, 'submit ids'
s = s.replace(old, new, 1)

# 5. the role name in the avatar menu
old = 'const roleLabel = currentUser?.campusRole === "system_admin" ? "مسؤول النظام" : currentUser?.campusRole === "schedule_coordinator" ? "منسق الجدول" : currentUser?.campusRole === "department_head" ? "رئيس القسم" : "مستخدم الكلية";'
new = 'const roleLabel = currentUser?.campusRole === "system_admin" ? "مسؤول النظام" : currentUser?.campusRole === "schedule_coordinator" ? "مسؤول الجداول العام" : currentUser?.campusRole === "department_head" ? "رئيس القسم" : currentUser?.campusRole === "department_officer" ? "مسؤول جداول القسم" : currentUser?.campusRole === "schedule_creator" ? "منشئ الجدول" : "مستخدم الكلية";'
assert old in s, 'roleLabel'
s = s.replace(old, new, 1)

open(p, 'w', encoding='utf-8').write(s)
print('board patched')
