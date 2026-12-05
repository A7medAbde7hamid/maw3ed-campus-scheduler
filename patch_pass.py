import re

for path in ['lib/permissions.ts', 'supabase/functions/campus-api/permissions.ts']:
    s = open(path, encoding='utf-8').read()

    old = '''    case "submit":
      if (admin) return yes;
      return scope.role === "schedule_creator" && scope.sameDepartment && scope.coversYear ? yes : no("role-cannot-submit");'''
    new = '''    case "submit":
      // Whoever may edit a session may send it for review: the creator for his
      // years, and the officers for their department. The admin for everything.
      if (admin) return yes;
      if (scope.role === "schedule_creator") return scope.sameDepartment && scope.coversYear ? yes : no("role-cannot-submit");
      if (scope.role === "department_officer" || scope.role === "schedule_coordinator") return scope.sameDepartment ? yes : no("role-cannot-submit");
      return no("role-cannot-submit");'''
    assert old in s, 'submit ' + path
    s = s.replace(old, new, 1)

    old = '''    case "department_review":
      if (admin) return yes;
      return scope.role === "department_officer" && scope.sameDepartment ? yes : no("role-cannot-review-department");'''
    new = '''    case "department_review":
      // The officer's step. Like the general officer's review it can be passed
      // through rather than stalling the schedule: the head of the same department
      // or the system admin may move the work past it.
      if (admin) return yes;
      if ((scope.role === "department_officer" || scope.role === "department_head") && scope.sameDepartment) return yes;
      return no("role-cannot-review-department");'''
    assert old in s, 'dept review ' + path
    s = s.replace(old, new, 1)

    open(path, 'w', encoding='utf-8').write(s)
    print('updated', path)

# tests: the pass-through behaviour and the wider submit
p = 'tests/permissions.test.ts'
s = open(p, encoding='utf-8').read()
old = '''  it("lets the head or the admin pass the general officer's review when nobody acts", () => {'''
new = '''  it("lets an officer of the department, the head or the admin submit", () => {
    expect(web.transitionAllowed(scope("schedule_coordinator"), "submit", "draft").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_officer"), "submit", "draft").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_head"), "submit", "draft").allowed).toBe(false);
    expect(web.transitionAllowed(scope("schedule_creator", { coversYear: false }), "submit", "draft").allowed).toBe(false);
  });
  it("lets the head or the admin pass the department officer's review when nobody acts", () => {
    expect(web.transitionAllowed(scope("department_head"), "department_review", "submitted").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_head", { sameDepartment: false }), "department_review", "submitted").allowed).toBe(false);
    expect(web.transitionAllowed(scope("schedule_coordinator"), "department_review", "submitted").allowed).toBe(false);
  });
  it("lets the head or the admin pass the general officer's review when nobody acts", () => {'''
assert old in s, 'test insert'
s = s.replace(old, new, 1)
open(p, 'w', encoding='utf-8').write(s)
print('tests updated')
