p = 'supabase/functions/campus-api/router.ts'
s = open(p, encoding='utf-8').read()

start = s.index('if (action === "schedule-transition") {')
end = s.index('if (action === "maintenance-create")')
block = s[start:end]

new_block = '''if (action === "schedule-transition") {
    const { transition, sessionIds, note } = body;
    if (!TRANSITIONS.includes(transition)) return reply({ error: "طلب اعتماد غير مكتمل." }, 400);
    if (!Array.isArray(sessionIds) || !sessionIds.length) return reply({ error: "طلب اعتماد غير مكتمل." }, 400);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const selected = current.schedule.sessions.filter((item) => sessionIds.includes(item.id));
    if (selected.length !== sessionIds.length) return reply({ error: "بعض المواعيد غير موجودة في الجدول." }, 409);
    const groupYear = new Map(current.schedule.groups.map((group) => [group.id, group.year]));
    const years = profile.campus_role === "schedule_creator" ? (profile.schedule_years ?? []) : null;
    // One message per refusal, so the screen can say why a button did nothing.
    const reasons: Record<string, string> = {
      "status-does-not-allow": "حالة بعض المواعيد لا تسمح بهذه الخطوة.",
      "role-cannot-submit": "الإرسال للمراجعة من منشئ الجدول المسؤول عن السنوات، أو من مسؤول النظام.",
      "role-cannot-review-department": "مراجعة القسم من مسؤول جداول القسم نفسه.",
      "role-cannot-review-college": "المراجعة العامة من مسؤول الجداول العام، أو رئيس القسم، أو مسؤول النظام.",
      "role-cannot-approve": "الاعتماد من رئيس القسم.",
      "role-cannot-publish": "النشر من مسؤول الجداول العام أو مسؤول النظام.",
      "role-cannot-return": "الإعادة متاحة لمن راجع الجدول في مرحلته.",
    };
    for (const session of selected) {
      const decision = transitionAllowed({
        role: profile.campus_role,
        sameDepartment: session.departmentId === profile.department_id,
        coversYear: years === null ? true : years.includes(groupYear.get(session.groupId) ?? -1),
      }, transition as Transition, (session.status ?? "draft") as Stage);
      if (!decision.allowed) return reply({ error: reasons[decision.reason] ?? "هذه الخطوة غير متاحة لصلاحيتك." }, decision.reason === "status-does-not-allow" ? 409 : 403);
    }
    if (transition === "approve" || transition === "publish") {
      const issue = selected.flatMap((session) => findIssues(session, current.schedule.sessions.filter((item) => item.id !== session.id), current.schedule.rooms).map((message) => ({ session: session.title, message })))[0];
      if (issue) return reply({ error: transition === "approve" ? "يوجد تعارض أو صيانة مؤثرة؛ لا يمكن اعتماد الجدول." : "يوجد تعارض قبل النشر.", conflicts: [issue] }, 409);
    }
    const nextStatus = stageAfter(transition as Transition);
    const sessions = current.schedule.sessions.map((item) => {
      if (!sessionIds.includes(item.id)) return item;
      if (transition === "submit") return { ...item, status: nextStatus, submittedBy: profile.display_name };
      if (transition === "department_review") return { ...item, status: nextStatus, departmentReviewedBy: profile.display_name };
      if (transition === "coordinator_review") return { ...item, status: nextStatus, coordinatorReviewedBy: profile.display_name };
      if (transition === "approve") return { ...item, status: nextStatus, approvedBy: profile.display_name };
      if (transition === "return") return { ...item, status: nextStatus, note };
      return { ...item, status: nextStatus };
    });
    const next = { ...current.schedule, sessions, published: transition === "publish" ? sessions.every((item) => item.status === "published") : current.schedule.published } as Schedule;
    const saved = await saveSchedule(authUser.id, current.version, next, { previous: current.schedule, action: `schedule-${transition}` });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    const transitionLogged = await audit(authUser.id, `schedule-${transition}`, `${selected.length} مواعيد: ${selected.slice(0, 3).map((item) => item.title).join("، ")}${selected.length > 3 ? "…" : ""}`);
    return reply({ saved: true, action: transition, status: nextStatus, ...(transitionLogged ? {} : { warning: "تم تنفيذ الخطوة، لكن سجل التغييرات لم يُكتب. أبلغ مسؤول النظام." }) });
  }

  '''

s = s[:start] + new_block + s[end:]
open(p, 'w', encoding='utf-8').write(s)
print('transition block replaced; old block was', len(block), 'chars')
