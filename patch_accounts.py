p = 'app/admin/accounts/page.tsx'
s = open(p, encoding='utf-8').read()

# a) all six roles are selectable now that the database accepts them
old = '''// The two schedule-chain roles stay out of the form until the database accepts
// them (prepared migration 20261205130000_schedule_roles.sql): creating one now
// would be refused by the server.
const selectableRoles: CampusRole[] = ["system_admin", "department_head", "schedule_coordinator", "student"];'''
new = '''const selectableRoles: CampusRole[] = ["system_admin", "department_head", "schedule_coordinator", "department_officer", "schedule_creator", "student"];
const yearNames: Record<number, string> = { 1: "الأولى", 2: "الثانية", 3: "الثالثة", 4: "الرابعة" };'''
assert old in s, 'selectable'
s = s.replace(old, new, 1)

# b) the account type carries the years
old = 'type Account = { id: string; name: string; email: string; campusRole: CampusRole; departmentId?: string; groupId?: string; active?: boolean; emailConfirmed?: boolean };'
new = 'type Account = { id: string; name: string; email: string; campusRole: CampusRole; departmentId?: string; groupId?: string; active?: boolean; emailConfirmed?: boolean; scheduleYears?: number[] | null };'
assert old in s, 'account type'
s = s.replace(old, new, 1)

# c) the form draft carries the years
old = 'const [draft, setDraft] = useState({ name: "", email: "", password: "", campusRole: "student" as CampusRole, departmentId: "", groupId: "" });'
new = 'const [draft, setDraft] = useState({ name: "", email: "", password: "", campusRole: "student" as CampusRole, departmentId: "", groupId: "", scheduleYears: [] as number[] });'
assert old in s, 'draft'
s = s.replace(old, new, 1)

# d) department for every role that works on one, and years for a creator
old = '''{["department_head","schedule_coordinator"].includes(draft.campusRole)&&<><label>القسم</label><select value={draft.departmentId} onChange={(e)=>setDraft({...draft,departmentId:e.target.value})} disabled={!optionsReady}>{departments.map((department)=><option key={department.id} value={department.id}>{department.name}</option>)}</select></>}'''
new = '''{["department_head","schedule_coordinator","department_officer","schedule_creator"].includes(draft.campusRole)&&<><label>القسم</label><select value={draft.departmentId} onChange={(e)=>setDraft({...draft,departmentId:e.target.value})} disabled={!optionsReady}>{departments.map((department)=><option key={department.id} value={department.id}>{department.name}</option>)}</select></>}{draft.campusRole==="schedule_creator"&&<><label>السنوات المسندة لمنشئ الجدول</label><div style={{display:"flex",gap:14,flexWrap:"wrap",padding:"4px 0"}}>{[1,2,3,4].map((year)=><label key={year} style={{display:"flex",alignItems:"center",gap:6}}><input type="checkbox" checked={draft.scheduleYears.includes(year)} onChange={(e)=>setDraft({...draft,scheduleYears:e.target.checked?[...draft.scheduleYears,year].sort((a,b)=>a-b):draft.scheduleYears.filter((item)=>item!==year)})}/> {yearNames[year]}</label>)}</div><p style={{color:"#718078",margin:"0 0 6px",fontSize:12}}>أي مجموعة سنوات: سنة واحدة، أو كل الأربع، أو توزيع غير متساوٍ. يمكن تعديلها لاحقًا.</p></>}'''
assert old in s, 'dept+years'
s = s.replace(old, new, 1)

# e) the create request carries the years, and the form resets them
old = 'const response = await fetch("/api/admin/accounts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });'
new = 'const response = await fetch("/api/admin/accounts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...draft, scheduleYears: draft.campusRole === "schedule_creator" ? draft.scheduleYears : undefined }) });'
assert old in s, 'post'
s = s.replace(old, new, 1)
old = 'setDraft({ ...draft, name: "", email: "", password: "", groupId: data.groups.find((group) => group.departmentId === draft.departmentId)?.id ?? "" });'
new = 'setDraft({ ...draft, name: "", email: "", password: "", scheduleYears: [], groupId: data.groups.find((group) => group.departmentId === draft.departmentId)?.id ?? "" });'
assert old in s, 'reset'
s = s.replace(old, new, 1)

# f) the list shows what a creator covers
old = '''<span>{account.name} · {labels[account.campusRole]}{account.departmentId?` · ${departments.find((d)=>d.id===account.departmentId)?.short??account.departmentId}`:""}'''
new = '''<span>{account.name} · {labels[account.campusRole]}{account.departmentId?` · ${departments.find((d)=>d.id===account.departmentId)?.short??account.departmentId}`:""}{account.campusRole==="schedule_creator"&&account.scheduleYears?.length?` · سنوات ${account.scheduleYears.map((year)=>yearNames[year]??year).join("، ")}`:""}'''
assert old in s, 'list years'
s = s.replace(old, new, 1)

# g) a way to reach the years screen
old = '''<a href="/admin/history" style={{color:"inherit"}}>سجل نسخ الجدول ←</a>'''
new = '''<a href="/admin/creators" style={{color:"inherit"}}>سنوات منشئي الجداول ←</a><a href="/admin/history" style={{color:"inherit"}}>سجل نسخ الجدول ←</a>'''
assert old in s, 'links'
s = s.replace(old, new, 1)

open(p, 'w', encoding='utf-8').write(s)
print('accounts page updated')
