// The action router: one branch per action the two apps can call.
import { admin, clientIp, corsHeaders, initialAdminEmail, mailer, officialOrigins, portalOrigins, reply } from "./config.ts";
import { asCampusUser, authenticatedUser, hasRole } from "./auth.ts";
import { decryptId, encryptId, hashId, validNationalId } from "./crypto.ts";
import { audit, auditMany, cairoToday, rateLimited, recentCount, tooMany } from "./limits.ts";
import { resolveWindow } from "./rules.ts";
import { ONLINE_ROOM_ID, findIssues, findWarnings, maintenanceMatch, readSchedule, roomClosedFor, rosterName, saveSchedule, validateSchedule } from "./schedule-model.ts";
import { applyPublishedProtection } from "./publish-guard.ts";
import { NOTIFY_AUDIENCE, emailAudience, notificationFor, recipientsOf } from "./notify-rules.ts";
import { mailBody, mailConfigured, sendMail } from "./mail.ts";
import { aalOf, needsSecondStep } from "./mfa.ts";
import { extractCatalog } from "./catalog-import.ts";
import { TRANSITIONS, canEditSchedule, stageAfter, transitionAllowed } from "./permissions.ts";
import { delegatedDepartments } from "./delegation.ts";

// Bump this on every deploy of the function.
const API_BUILD = "2026-12-05.5";
import type { Stage, Transition } from "./permissions.ts";
import type { Profile, Role } from "./auth.ts";
import type { Schedule } from "./baseline.ts";

// A creator's years: one to four of 1..4, no duplicates. Refused here before the
// database constraint sees it, so the message is a sentence rather than a code.
function normalizeYears(value: unknown): number[] | null {
  if (!Array.isArray(value) || !value.length || value.length > 4) return null;
  const years = [...new Set(value.map((item) => Number(item)))];
  if (years.length !== value.length) return null;
  if (years.some((item) => !Number.isInteger(item) || item < 1 || item > 4)) return null;
  return years.sort((a, b) => a - b);
}

// The ids a session may point at. Read on save so a link can never name a
// lecturer or course that no longer exists.
async function catalogIds() {
  const [lecturers, courses] = await Promise.all([
    admin.from("campus_lecturers").select("id"),
    admin.from("campus_courses").select("id"),
  ]);
  return {
    lecturers: new Set((lecturers.data ?? []).map((row: any) => String(row.id))),
    courses: new Set((courses.data ?? []).map((row: any) => String(row.id))),
  };
}

// Buildings live in their own table, so the college can add one without a
// deploy. The old fixed list stays as the fallback when the table is empty or
// unreadable, so a room can always be saved.
const LEGACY_BUILDINGS = ["A", "G", "D", "F", "C", "Online"];
async function buildingAllowed(code: string): Promise<boolean> {
  if (code === "Online") return true;
  const { data } = await admin.from("campus_buildings").select("code").eq("active", true);
  const known = (data ?? []).map((row: any) => String(row.code));
  if (!known.length) return LEGACY_BUILDINGS.includes(code);
  return known.includes(code);
}

export async function handler(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST") return reply({ error: "طريقة الطلب غير مدعومة." }, 405);
  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== "string") return reply({ error: "الطلب غير مكتمل." }, 400);
  const action = body.action as string;

  if (action === "setup-status") {
    const { data, error } = await admin.from("campus_setup_state").select("initialized").eq("id", 1).single();
    if (error || !data) return reply({ error: "قاعدة البيانات لم تكتمل تهيئتها." }, 503);
    return reply({ initialized: data.initialized });
  }
  // Lets the first-admin form ask the server whether this address may create the
  // initial administrator, without the address ever reaching the browser bundle.
  if (action === "bootstrap-check") {
    if (await rateLimited("bootstrap-check", 60, 600)) return tooMany();
    await admin.from("campus_rate_limit").insert({ bucket: "bootstrap-check" });
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!initialAdminEmail) return reply({ allowed: false, error: "لم يضبط الخادم بريد مسؤول النظام الأول (INITIAL_ADMIN_EMAIL)." }, 503);
    return reply({ allowed: Boolean(email) && email === initialAdminEmail });
  }

  if (action === "health") {
    // One cheap read is enough to prove the database answers (brief PERF-02).
    // The old version made two requests per call, and monitors poll this.
    const { error } = await admin.from("campus_setup_state").select("id").eq("id", 1).maybeSingle();
    const ok = !error;
    // The build marker is bumped on every deploy so a monitor can tell which
    // function version is live (see docs/PRODUCTION_READINESS.md).
    return reply({ ok, storage: ok ? "supabase" : "unavailable", build: API_BUILD }, ok ? 200 : 503);
  }

  if (action === "registration-options") {
    if (await rateLimited(`opts:${clientIp(request)}`, 60, 600)) return tooMany();
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الكلية غير متاحة الآن." }, 503);
    const { data: covered } = await admin.from("campus_student_registry").select("department_id,group_id").limit(5000);
    const coveredGroups = new Set((covered ?? []).map((row: any) => row.group_id));
    const coveredDepartments = new Set((covered ?? []).map((row: any) => row.department_id));
    return reply({
      departments: current.schedule.departments.filter((d: any) => coveredDepartments.has(d.id)).map((d: any) => ({ id: d.id, name: d.name })),
      groups: current.schedule.groups.filter((g: any) => coveredGroups.has(g.id)).map((g: any) => ({ id: g.id, departmentId: g.departmentId, year: g.year, section: g.section, bigGroup: g.bigGroup ?? null, label: g.label })),
    });
  }

  if (action === "student-register") {
    const fullName = typeof body.fullName === "string" ? body.fullName.trim().replace(/\s+/g, " ") : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const nationalId = typeof body.nationalId === "string" ? body.nationalId.trim() : "";
    const studentCode = typeof body.studentCode === "string" ? body.studentCode.trim() : "";
    const ip = clientIp(request);
    if (await rateLimited(`reg-ip:${ip}`, 20, 900) || await rateLimited("reg-all", 400, 3600)) return tooMany();
    if (fullName.split(" ").length < 3 || fullName.length > 120) return reply({ error: "اكتب الاسم الثلاثي كاملًا (٣ أسماء على الأقل)." }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return reply({ error: "اكتب بريدًا إلكترونيًا صحيحًا." }, 400);
    if (password.length < 12 || password.length > 128) return reply({ error: "كلمة المرور ١٢ حرفًا على الأقل." }, 400);
    if (!validNationalId(nationalId)) return reply({ error: "الرقم القومي غير صحيح. تأكد من الأرقام الـ١٤." }, 400);
    if (!/^\d{7}$/.test(studentCode)) return reply({ error: "أدخل كود الطالب المكوّن من ٧ أرقام." }, 400);
    const { data: setup } = await admin.from("campus_setup_state").select("initialized").eq("id", 1).maybeSingle();
    if (!setup?.initialized) return reply({ error: "النظام لم تكتمل تهيئته بعد." }, 503);
    const codeError = "تعذر تسجيل الكود. تأكد من صحته وأنه لم يُستخدم، ثم حاول مرة أخرى.";
    const genericError = "تعذر إكمال التسجيل. تأكد من بياناتك، وإن كان لديك حساب بالفعل فسجّل الدخول.";
    if (await recentCount(`regfail:${ip}`, 3600) >= 6 || await recentCount("regfail-all", 3600) >= 200) return tooMany();
    // Department and section come from the registry row, never from the form.
    const { data: registry } = await admin.from("campus_student_registry").select("department_id,group_id,display_name").eq("student_code", studentCode).is("claimed_by", null).maybeSingle();
    if (!registry || !registry.group_id) {
      await admin.from("campus_rate_limit").insert([{ bucket: `regfail:${ip}` }, { bucket: "regfail-all" }]);
      return reply({ error: codeError }, 400);
    }
    const departmentId = registry.department_id as string; const groupId = registry.group_id as string;
    // The roster name wins over the form: the student is the person the college list names for this code.
    const officialName = rosterName((registry as any).display_name) ?? fullName;
    const idHash = await hashId(nationalId);
    const { data: dupId } = await admin.from("campus_student_private").select("user_id").eq("national_id_hash", idHash).maybeSingle();
    if (dupId) return reply({ error: genericError }, 400);
    const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: false, user_metadata: { full_name: officialName, entered_name: fullName } });
    if (createError || !created.user) return reply({ error: genericError }, 400 );
    const userId = created.user.id;
    const rollback = async () => {
      await admin.from("campus_student_registry").update({ claimed_by: null, registered_at: null }).eq("student_code", studentCode).eq("claimed_by", userId);
      await admin.auth.admin.deleteUser(userId);
    };
    const { data: claim } = await admin.from("campus_student_registry").update({ claimed_by: userId, registered_at: new Date().toISOString() }).eq("student_code", studentCode).is("claimed_by", null).select("student_code").maybeSingle();
    if (!claim) { await admin.auth.admin.deleteUser(userId); return reply({ error: codeError }, 409); }
    const { error: profileError } = await admin.from("campus_profiles").insert({ id: userId, email, display_name: officialName, campus_role: "student", department_id: departmentId, group_id: groupId, active: true });
    if (profileError) { await rollback(); return reply({ error: genericError }, 409); }
    const { error: privateError } = await admin.from("campus_student_private").insert({ user_id: userId, national_id_enc: await encryptId(nationalId), national_id_hash: idHash, national_id_last4: nationalId.slice(-4), student_code: studentCode });
    if (privateError) { await rollback(); return reply({ error: genericError }, 409); }
    const origin = request.headers.get("origin");
    const redirectTo = `${origin && portalOrigins.includes(origin) ? origin : portalOrigins[0]}/`;
    const { error: mailError } = await mailer.auth.resend({ type: "signup", email, options: { emailRedirectTo: redirectTo } });
    return reply({ created: true, confirmationSent: !mailError }, 201);
  }

  const auth = await authenticatedUser(request);
  if (!("authUser" in auth)) return reply({ error: auth.error }, auth.status);
  const { authUser, profile } = auth;

  // An administrator who has an authenticator enrolled must pass it on every
  // privileged call, not only at the sign-in screen. Administrators who have not
  // enrolled yet are let through so the rollout cannot lock anyone out.
  if (profile?.active && needsSecondStep(profile.campus_role, Boolean(profile.mfa_enrolled), auth.token)) {
    return reply({ error: "سجّل التحقق بخطوتين للمتابعة.", mfaRequired: true }, 403);
  }

  if (action === "mfa-state") {
    // Only a session that already passed the authenticator may claim enrollment;
    // turning it off is always allowed so a lost phone is recoverable.
    const enrolled = body.enrolled === true;
    if (enrolled && aalOf(auth.token) !== "aal2") return reply({ error: "أكمل التحقق بخطوتين أولًا." }, 409);
    const { error } = await admin.from("campus_profiles").update({ mfa_enrolled: enrolled }).eq("id", authUser.id);
    if (error) return reply({ error: "تعذر تحديث حالة التحقق بخطوتين." }, 500);
    await audit(authUser.id, enrolled ? "mfa-enrolled" : "mfa-removed", profile?.campus_role ?? null);
    return reply({ enrolled });
  }

  if (action === "bootstrap-admin") {
    if (profile) return reply({ error: "حسابك مُهيأ بالفعل.", user: asCampusUser(authUser, profile) }, 409);
    if ((authUser.email ?? "").trim().toLowerCase() !== initialAdminEmail) return reply({ error: "إنشاء مسؤول النظام الأول متاح للبريد الذي حدده مالك النظام فقط." }, 403);
    const { data: claim, error: claimError } = await admin.from("campus_setup_state")
      .update({ initialized: true, initial_admin_id: authUser.id, updated_at: new Date().toISOString() })
      .eq("id", 1).eq("initialized", false).select("id").maybeSingle();
    if (claimError || !claim) return reply({ error: "تم إنشاء مسؤول النظام الأول بالفعل." }, 409);
    const { data: created, error: profileError } = await admin.from("campus_profiles").insert({
      id: authUser.id, email: (authUser.email ?? "").toLowerCase(), display_name: String(authUser.user_metadata?.full_name ?? authUser.email ?? "مسؤول النظام"), campus_role: "system_admin", active: true,
    }).select("id,email,display_name,campus_role,department_id,group_id,active").single();
    if (profileError || !created) {
      await admin.from("campus_setup_state").update({ initialized: false, initial_admin_id: null, updated_at: new Date().toISOString() }).eq("id", 1).eq("initial_admin_id", authUser.id);
      return reply({ error: "تعذر إكمال إنشاء حساب المسؤول." }, 500);
    }
    return reply({ created: true, user: asCampusUser(authUser, created as Profile) }, 201);
  }

  if (action === "student-claim") {
    if (profile) return reply({ error: "هذا الحساب مرتبط بالفعل بنظام الكلية." }, 409);
    if (!authUser.email_confirmed_at) return reply({ error: "أكد بريدك الإلكتروني قبل ربط الكود." }, 403);
    if (await rateLimited(`claim:${authUser.id}`, 5, 900) || await rateLimited(`claim-ip:${clientIp(request)}`, 10, 900)) return tooMany();
    const studentCode = typeof body.studentCode === "string" ? body.studentCode.trim() : "";
    if (!/^\d{7}$/.test(studentCode)) return reply({ error: "أدخل كود الطالب المكوّن من ٧ أرقام." }, 400);
    const { data: setup } = await admin.from("campus_setup_state").select("initialized").eq("id", 1).maybeSingle();
    if (!setup?.initialized) return reply({ error: "حسابك محفوظ، لكن مسؤول النظام لم يُكمل الإعداد بعد. لا تُعد التسجيل. بعد تهيئة النظام، سجّل الدخول وأدخل كودك مرة أخرى." }, 503);
    const { data: student } = await admin.from("campus_student_registry")
      .select("department_id,group_id,display_name").eq("student_code", studentCode).is("claimed_by", null).maybeSingle();
    if (!student) return reply({ error: "تعذر تسجيل الكود. تأكد من صحته وأنه لم يُستخدم، ثم حاول مرة أخرى." }, 400);
    const { data: claim } = await admin.from("campus_student_registry")
      .update({ claimed_by: authUser.id, registered_at: new Date().toISOString() })
      .eq("student_code", studentCode).is("claimed_by", null).select("student_code").maybeSingle();
    if (!claim) return reply({ error: "تعذر تسجيل الكود. تأكد من صحته وأنه لم يُستخدم، ثم حاول مرة أخرى." }, 409);
    const displayName = rosterName((student as any).display_name) ?? (String(authUser.user_metadata?.full_name ?? "طالب").trim().slice(0, 120) || "طالب");
    const { data: created, error: profileError } = await admin.from("campus_profiles").insert({
      id: authUser.id,
      email: (authUser.email ?? "").toLowerCase(),
      display_name: displayName,
      campus_role: "student",
      department_id: student.department_id,
      group_id: student.group_id,
      active: true,
    }).select("id,email,display_name,campus_role,department_id,group_id,active").single();
    if (profileError || !created) {
      await admin.from("campus_student_registry").update({ claimed_by: null, registered_at: null }).eq("student_code", studentCode).eq("claimed_by", authUser.id);
      return reply({ error: "تعذر إكمال تسجيل الطالب. سجّل الدخول وحاول ربط الكود مرة أخرى." }, 409);
    }
    return reply({ created: true, user: asCampusUser(authUser, created as Profile) }, 201);
  }

  if (!profile?.active) return reply({ error: "الحساب غير مفعّل أو لم يخصص له مسؤول النظام دورًا." }, 403);
  if (action === "profile") return reply({ user: asCampusUser(authUser, profile) });

  if (action === "accounts-list") {
    const officer = hasRole(profile, "department_officer");
    if (!hasRole(profile, "system_admin") && !officer) return reply({ error: "هذه الصفحة لمسؤول النظام فقط." }, 403);
    const columns = "id,email,display_name,campus_role,department_id,group_id,active,created_at";
    // schedule_years arrives with the roles migration. Until it is applied the
    // column does not exist, so fall back to the plain list instead of failing.
    const withYears = await admin.from("campus_profiles").select(`${columns},schedule_years`).order("created_at", { ascending: false });
    const plain = withYears.error ? await admin.from("campus_profiles").select(columns).order("created_at", { ascending: false }) : null;
    const profiles = (plain ? plain.data : withYears.data) as any[] | null;
    const profilesError = plain ? plain.error : withYears.error;
    const { data: userList, error: usersError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (profilesError || usersError) return reply({ error: "تعذر تحميل الحسابات." }, 500);
    const users = new Map(userList.users.map((item) => [item.id, item]));
    // A department officer sees only the creators of his own department: that is
    // the one thing he is allowed to change here.
    const rows = (profiles ?? []).filter((item) => !officer || (item.campus_role === "schedule_creator" && item.department_id === profile.department_id));
    return reply(rows.map((item) => ({ id: item.id, name: item.display_name, email: item.email, campusRole: item.campus_role, departmentId: item.department_id, groupId: item.group_id, active: item.active, createdAt: item.created_at, scheduleYears: (item as { schedule_years?: number[] | null }).schedule_years ?? null, emailConfirmed: !!users.get(item.id)?.email_confirmed_at })));
  }

  if (action === "audit-list") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "سجل التعديلات لمسؤول النظام فقط." }, 403);
    const { data: rows, error: rowsError } = await admin.from("campus_audit_log").select("*").order("created_at", { ascending: false }).limit(200);
    if (rowsError) return reply({ error: "تعذر تحميل سجل التعديلات." }, 500);
    const actorIds = [...new Set((rows ?? []).map((row: any) => row.actor).filter(Boolean))];
    const { data: people } = actorIds.length ? await admin.from("campus_profiles").select("id,display_name,campus_role").in("id", actorIds) : { data: [] as any[] };
    const names = new Map((people ?? []).map((person: any) => [person.id, person]));
    return reply((rows ?? []).map((row: any) => ({ id: row.id, at: row.created_at, action: row.action, target: row.target, actor: row.actor ? (names.get(row.actor)?.display_name ?? "حساب محذوف") : "النظام", role: row.actor ? names.get(row.actor)?.campus_role ?? null : null })));
  }

  if (action === "notifications-list") {
    const { data: rows, error: rowsError } = await admin.from("campus_notifications")
      .select("id,kind,title,body,count,department_id,actor_name,read_at,created_at")
      .eq("recipient_id", authUser.id).order("created_at", { ascending: false }).limit(40);
    if (rowsError) return reply({ error: "تعذر تحميل الإشعارات." }, 500);
    const list = (rows ?? []).map((row: any) => ({ id: row.id, kind: row.kind, title: row.title, body: row.body, count: row.count, departmentId: row.department_id, actor: row.actor_name, read: Boolean(row.read_at), at: row.created_at }));
    return reply({ notifications: list, unread: list.filter((row) => !row.read).length });
  }

  if (action === "notifications-read") {
    const ids = Array.isArray(body.ids) ? body.ids.filter((id: unknown) => typeof id === "string").slice(0, 200) : [];
    let query = admin.from("campus_notifications").update({ read_at: new Date().toISOString() }).eq("recipient_id", authUser.id).is("read_at", null);
    if (ids.length) query = query.in("id", ids);
    const { error: readError } = await query;
    if (readError) return reply({ error: "تعذر تحديث حالة الإشعارات." }, 500);
    return reply({ read: true });
  }

  if (action === "students-list") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه الصفحة لمسؤول النظام فقط." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير متاحة." }, 503);
    const full = body.full === true;
    const [{ data: students, error: studentsError }, { data: privates }, { data: registry }] = await Promise.all([
      admin.from("campus_profiles").select("id,email,display_name,department_id,group_id,active,created_at").eq("campus_role", "student").order("created_at", { ascending: false }),
      // The list never touches national_id_enc: it shows the stored last four
      // digits (PERF-01). Only the audited full export asks for the ciphertext.
      admin.from("campus_student_private").select(full ? "user_id,national_id_enc,student_code,national_id_last4" : "user_id,student_code,national_id_last4"),
      admin.from("campus_student_registry").select("claimed_by,student_code"),
    ]);
    if (studentsError) return reply({ error: "تعذر تحميل الطلاب." }, 500);
    const priv = new Map((privates ?? []).map((row: any) => [row.user_id, row]));
    const codes = new Map((registry ?? []).filter((row: any) => row.claimed_by).map((row: any) => [row.claimed_by, row.student_code]));
    if (full) await audit(authUser.id, "students-export", `${students?.length ?? 0} rows`);
    // National IDs are never decrypted to build a list. Loading them here meant
    // every plain list request unlocked every ID just to show four digits
    // (brief PERF-01). The list says only whether an ID exists; the value comes
    // from students-reveal (one student, audited) or the audited full export.
    const decrypted = new Map<string, string>();
    if (full) {
      let decryptFailures = 0;
      for (const row of privates ?? []) {
        try { decrypted.set((row as any).user_id, await decryptId((row as any).national_id_enc)); }
        catch { decryptFailures += 1; }
      }
      if (decryptFailures) return reply({ error: `تعذر فك تشفير ${decryptFailures} رقم قومي. التصدير توقف حتى لا يخرج ملف ناقص. راجع مفتاح التشفير.` }, 500);
    }
    const all = await Promise.all((students ?? []).map(async (row: any) => {
      const group = current.schedule.groups.find((item: any) => item.id === row.group_id) as any;
      const department = current.schedule.departments.find((item: any) => item.id === row.department_id) as any;
      return { id: row.id, name: row.display_name, email: row.email, nationalId: full ? (decrypted.get(row.id) ?? "") : undefined, hasNationalId: Boolean(priv.get(row.id)), nationalIdLast4: (priv.get(row.id) as any)?.national_id_last4 ?? null, studentCode: priv.get(row.id)?.student_code ?? codes.get(row.id) ?? "", departmentId: row.department_id, department: department?.name ?? row.department_id, groupId: row.group_id, year: group?.year ?? null, section: group?.section ?? null, bigGroup: group?.bigGroup ?? null, active: row.active !== false, registeredAt: row.created_at };
    }));
    // Filtering and paging happen here, not in the browser (brief PERF-01): the
    // screen used to download every student and narrow them client-side.
    const q = String(body.q ?? "").trim().toLowerCase();
    const status = String(body.status ?? "");
    const filtered = all.filter((row) => {
      if (body.department && row.departmentId !== body.department) return false;
      if (body.year && String(row.year ?? "") !== String(body.year)) return false;
      if (body.section && String(row.section ?? "") !== String(body.section)) return false;
      if (body.bigGroup && String(row.bigGroup ?? "") !== String(body.bigGroup)) return false;
      if (status === "active" && !row.active) return false;
      if (status === "disabled" && row.active) return false;
      if (q) {
        const hay = `${row.name} ${row.email} ${row.studentCode} ${row.nationalIdLast4 ?? ""} ${row.department} ${row.section ?? ""} ${row.year ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // The export keeps returning a plain array of everything the filters matched.
    if (full) return reply(filtered);
    const wantsPaging = body.page !== undefined || body.pageSize !== undefined || q || body.department || body.year || body.section || body.bigGroup || status;
    if (!wantsPaging) return reply(filtered);
    const requested = Number(body.pageSize);
    const pageSize = Number.isInteger(requested) && requested > 0 ? Math.min(requested, 500) : filtered.length;
    const requestedPage = Number(body.page);
    const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const start = (page - 1) * (pageSize || filtered.length);
    return reply({ students: pageSize ? filtered.slice(start, start + pageSize) : filtered, total: filtered.length, page, pageSize: pageSize || filtered.length });
  }

  if (action === "students-reveal") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه الصفحة لمسؤول النظام فقط." }, 403);
    const id = typeof body.id === "string" ? body.id : "";
    const { data } = await admin.from("campus_student_private").select("national_id_enc").eq("user_id", id).maybeSingle();
    if (!data) return reply({ error: "غير موجود." }, 404);
    await audit(authUser.id, "national-id-reveal", id);
    try { return reply({ nationalId: await decryptId((data as any).national_id_enc) }); }
    catch { return reply({ error: "تعذر فك التشفير. راجع مفتاح التشفير." }, 500); }
  }

  // One-off, admin-only backfill of the masked national ID (brief PERF-01).
  // The encryption key lives only in this function's secrets, so the mask cannot
  // be derived in SQL. Runs once; re-running only fills rows that have no mask,
  // unless body.force is true. Returns counts only - never an ID.
  if (action === "students-mask-backfill") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه العملية لمسؤول النظام فقط." }, 403);
    const force = body.force === true;
    const { data: rows, error: rowsError } = await admin.from("campus_student_private").select("user_id,national_id_enc,national_id_last4");
    if (rowsError) return reply({ error: "تعذر تحميل الأرقام القومية." }, 500);
    let updated = 0, skipped = 0, failed = 0;
    for (const row of rows ?? []) {
      const current4 = (row as any).national_id_last4 as string | null;
      if (current4 && !force) { skipped += 1; continue; }
      const enc = (row as any).national_id_enc as string | null;
      if (!enc) { skipped += 1; continue; }
      try {
        const plain = await decryptId(enc);
        const digits = String(plain ?? "").replace(/\D/g, "");
        const last4 = digits.slice(-4);
        if (last4.length !== 4) { failed += 1; continue; }
        const { error: updateError } = await admin.from("campus_student_private").update({ national_id_last4: last4 }).eq("user_id", (row as any).user_id);
        if (updateError) { failed += 1; continue; }
        updated += 1;
      } catch { failed += 1; }
    }
    await audit(authUser.id, "students-mask-backfill", `updated ${updated}, skipped ${skipped}, failed ${failed}`);
    return reply({ updated, skipped, failed });
  }

  // Departments and study groups as they stand in the live schedule, for the student page filters and forms.
  if (action === "students-options") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه الصفحة لمسؤول النظام فقط." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير متاحة." }, 503);
    return reply({
      departments: current.schedule.departments.map((department: any) => ({ id: department.id, name: department.name })),
      groups: current.schedule.groups.map((group: any) => ({ id: group.id, departmentId: group.departmentId, year: group.year, section: group.section, bigGroup: group.bigGroup ?? null, label: group.label })),
    });
  }

  // What the college roster says about one code, so the admin sees the name and section before creating the account.
  if (action === "registry-lookup") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه الصفحة لمسؤول النظام فقط." }, 403);
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!/^\d{7}$/.test(code)) return reply({ found: false, error: "كود الطالب ٧ أرقام." }, 400);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير متاحة." }, 503);
    const { data: row } = await admin.from("campus_student_registry").select("student_code,display_name,department_id,group_id,claimed_by,roster_status").eq("student_code", code).maybeSingle();
    if (!row) return reply({ found: false });
    const group = current.schedule.groups.find((item: any) => item.id === row.group_id) as any;
    const department = current.schedule.departments.find((item: any) => item.id === row.department_id) as any;
    return reply({
      found: true, claimed: !!row.claimed_by, name: rosterName((row as any).display_name) ?? "",
      departmentId: row.department_id, department: department?.name ?? row.department_id,
      groupId: row.group_id, label: group?.label ?? "", year: group?.year ?? null, section: group?.section ?? null, bigGroup: group?.bigGroup ?? null,
      rosterStatus: (row as any).roster_status ?? null,
    });
  }

  // Create a student account from a roster code: name, department and section come from the roster row.
  if (action === "student-create") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه العملية لمسؤول النظام فقط." }, 403);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const code = typeof body.studentCode === "string" ? body.studentCode.trim() : "";
    const typedName = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return reply({ error: "اكتب بريدًا إلكترونيًا صحيحًا." }, 400);
    if (password.length < 12 || password.length > 128) return reply({ error: "كلمة المرور ١٢ حرفًا على الأقل." }, 400);
    if (!/^\d{7}$/.test(code)) return reply({ error: "كود الطالب ٧ أرقام." }, 400);
    const { data: row } = await admin.from("campus_student_registry").select("student_code,display_name,department_id,group_id,claimed_by").eq("student_code", code).maybeSingle();
    if (!row) return reply({ error: "هذا الكود غير موجود في كشف الكلية." }, 404);
    if (row.claimed_by) return reply({ error: "هذا الكود مرتبط بحساب بالفعل." }, 409);
    const name = rosterName((row as any).display_name) ?? typedName;
    if (!name) return reply({ error: "اكتب اسم الطالب." }, 400);
    const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
    if (createError || !created.user) return reply({ error: /already|registered|exists/i.test(createError?.message ?? "") ? "هذا البريد مسجل بالفعل." : "تعذر إنشاء الحساب." }, 400);
    const userId = created.user.id;
    const { data: claim } = await admin.from("campus_student_registry").update({ claimed_by: userId, registered_at: new Date().toISOString() }).eq("student_code", code).is("claimed_by", null).select("student_code").maybeSingle();
    if (!claim) { await admin.auth.admin.deleteUser(userId); return reply({ error: "هذا الكود مرتبط بحساب بالفعل." }, 409); }
    const { error: profileError } = await admin.from("campus_profiles").insert({ id: userId, email, display_name: name, campus_role: "student", department_id: row.department_id, group_id: row.group_id, active: true });
    if (profileError) {
      await admin.from("campus_student_registry").update({ claimed_by: null, registered_at: null }).eq("student_code", code).eq("claimed_by", userId);
      await admin.auth.admin.deleteUser(userId);
      return reply({ error: profileError.code === "23505" ? "هذا البريد مسجل بالفعل." : "تعذر حفظ بيانات الطالب." }, 409);
    }
    await audit(authUser.id, "student-create", `${code}:${email}`);
    return reply({ created: true, user: { id: userId, name, email, campusRole: "student", departmentId: row.department_id, groupId: row.group_id, active: true } }, 201);
  }

  if (action === "student-update") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه العملية لمسؤول النظام فقط." }, 403);
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return reply({ error: "طلب غير مكتمل." }, 400);
    const { data: target } = await admin.from("campus_profiles").select("id,email,display_name,campus_role,department_id,group_id,active").eq("id", id).maybeSingle();
    if (!target || target.campus_role !== "student") return reply({ error: "الطالب غير موجود." }, 404);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير متاحة." }, 503);
    const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : target.display_name;
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : target.email;
    const newCode = typeof body.studentCode === "string" ? body.studentCode.trim() : "";
    let departmentId = typeof body.departmentId === "string" && body.departmentId ? body.departmentId : target.department_id ?? "";
    let groupId = typeof body.groupId === "string" && body.groupId ? body.groupId : target.group_id ?? "";
    if (!name || name.length > 120) return reply({ error: "اكتب اسمًا صحيحًا." }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return reply({ error: "اكتب بريدًا إلكترونيًا صحيحًا." }, 400);
    if (newCode && !/^\d{7}$/.test(newCode)) return reply({ error: "كود الطالب ٧ أرقام." }, 400);
    const { data: currentRow } = await admin.from("campus_student_registry").select("student_code,group_id,department_id").eq("claimed_by", id).maybeSingle();
    let codeChanged = false;
    if (newCode && newCode !== (currentRow?.student_code ?? "")) {
      const { data: nextRow } = await admin.from("campus_student_registry").select("student_code,department_id,group_id,claimed_by").eq("student_code", newCode).maybeSingle();
      if (!nextRow) return reply({ error: "هذا الكود غير موجود في كشف الكلية." }, 404);
      if (nextRow.claimed_by && nextRow.claimed_by !== id) return reply({ error: "هذا الكود مرتبط بطالب آخر." }, 409);
      const { data: claimed } = await admin.from("campus_student_registry").update({ claimed_by: id, registered_at: new Date().toISOString() }).eq("student_code", newCode).is("claimed_by", null).select("student_code").maybeSingle();
      if (!claimed) return reply({ error: "هذا الكود مرتبط بطالب آخر." }, 409);
      if (currentRow) await admin.from("campus_student_registry").update({ claimed_by: null, registered_at: null }).eq("student_code", currentRow.student_code).eq("claimed_by", id);
      await admin.from("campus_student_private").update({ student_code: newCode }).eq("user_id", id);
      // A new code brings its own roster section: the roster row decides, not the form.
      departmentId = nextRow.department_id as string; groupId = nextRow.group_id as string;
      codeChanged = true;
    }
    const group = current.schedule.groups.find((item: any) => item.id === groupId) as any;
    const department = current.schedule.departments.find((item: any) => item.id === departmentId) as any;
    if (!group || !department || group.departmentId !== departmentId) return reply({ error: "اختر قسمًا ومجموعة متطابقين." }, 400);
    if (email !== target.email) {
      const { data: emailTaken } = await admin.from("campus_profiles").select("id").eq("email", email).neq("id", id).maybeSingle();
      if (emailTaken) return reply({ error: "هذا البريد مستخدم لحساب آخر." }, 409);
      const { error: authError } = await admin.auth.admin.updateUserById(id, { email, email_confirm: true, user_metadata: { full_name: name } });
      if (authError) return reply({ error: /already|registered|exists/i.test(authError.message ?? "") ? "هذا البريد مستخدم لحساب آخر." : "تعذر تحديث البريد الإلكتروني." }, 400);
    } else if (name !== target.display_name) {
      await admin.auth.admin.updateUserById(id, { user_metadata: { full_name: name } });
    }
    const { error: updateError } = await admin.from("campus_profiles").update({ display_name: name, email, department_id: departmentId, group_id: groupId, updated_at: new Date().toISOString() }).eq("id", id);
    if (updateError) return reply({ error: updateError.code === "23505" ? "هذا البريد مستخدم لحساب آخر." : "تعذر تحديث بيانات الطالب." }, 409);
    // Keep the roster row in step with the section the admin set, so registration and the admin view never disagree.
    if (!codeChanged && currentRow && (currentRow.group_id !== groupId || currentRow.department_id !== departmentId)) {
      await admin.from("campus_student_registry").update({ group_id: groupId, department_id: departmentId }).eq("student_code", currentRow.student_code).eq("claimed_by", id);
    }
    await audit(authUser.id, "student-update", `${email}:${name}`);
    return reply({ updated: true, user: { id, name, email, campusRole: "student", departmentId, groupId, active: target.active } });
  }

  if (action === "student-delete") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه العملية لمسؤول النظام فقط." }, 403);
    const id = typeof body.id === "string" ? body.id : "";
    const confirm = typeof body.confirm === "string" ? body.confirm.trim() : "";
    if (!id) return reply({ error: "طلب غير مكتمل." }, 400);
    if (id === authUser.id) return reply({ error: "لا يمكنك حذف حسابك." }, 409);
    const { data: target } = await admin.from("campus_profiles").select("id,email,display_name,campus_role").eq("id", id).maybeSingle();
    if (!target || target.campus_role !== "student") return reply({ error: "الطالب غير موجود." }, 404);
    const { data: row } = await admin.from("campus_student_registry").select("student_code").eq("claimed_by", id).maybeSingle();
    const expected = row?.student_code ?? target.email;
    if (confirm !== expected) return reply({ error: "اكتب كود الطالب كما هو لتأكيد الحذف." }, 400);
    await admin.from("campus_student_registry").update({ claimed_by: null, registered_at: null }).eq("claimed_by", id);
    const { error: deleteError } = await admin.auth.admin.deleteUser(id);
    if (deleteError) return reply({ error: "تعذر حذف الحساب. حاول مرة أخرى." }, 400);
    await audit(authUser.id, "student-delete", `${target.email}:${target.display_name}`);
    return reply({ deleted: true });
  }

  if (action === "maintenance-delete") {
    if (!hasRole(profile, "system_admin", "schedule_coordinator")) return reply({ error: "ليس لديك صلاحية." }, 403);
    const roomId = typeof body.roomId === "string" ? body.roomId : ""; const recordId = typeof body.recordId === "string" ? body.recordId : "";
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const room = current.schedule.rooms.find((item) => item.id === roomId) as any;
    if (!room?.maintenance?.some((record: any) => record.id === recordId)) return reply({ error: "سجل الصيانة غير موجود." }, 404);
    const maintenance = room.maintenance.filter((record: any) => record.id !== recordId);
    const today = cairoToday();
    const updatedRoom = { ...room, maintenance, state: maintenance.some((m: any) => m.startDate <= today && m.endDate >= today) ? "maintenance" : "available" };
    const saved = await saveSchedule(authUser.id, current.version, { ...current.schedule, rooms: current.schedule.rooms.map((item) => item.id === roomId ? updatedRoom : item) } as Schedule, { previous: current.schedule, action: "maintenance-delete" });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    await audit(authUser.id, "maintenance-delete", `${roomId}:${recordId}`);
    return reply({ saved: true });
  }

  if (action === "pending-registrations") {
    // BE-01: somebody who signed up but never got a profile is stuck - either the
    // confirmation email never arrived or they never entered their roster code.
    // Without this list the admin cannot see them at all, because every other
    // screen reads campus_profiles.
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه الصفحة لمسؤول النظام فقط." }, 403);
    const [{ data: profiles }, { data: userList, error }] = await Promise.all([
      admin.from("campus_profiles").select("id"),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);
    if (error) return reply({ error: "تعذر تحميل التسجيلات المعلقة." }, 500);
    const known = new Set((profiles ?? []).map((row: any) => row.id));
    const pending = (userList?.users ?? []).filter((user) => !known.has(user.id)).map((user) => ({ id: user.id, email: user.email ?? "", createdAt: user.created_at, confirmed: !!user.email_confirmed_at }));
    return reply({ pending, truncated: (userList?.users?.length ?? 0) >= 1000 });
  }

  if (action === "account-create") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه العملية لمسؤول النظام فقط." }, 403);
    const { name, email, password, campusRole, departmentId, groupId } = body;
    const allowed: Role[] = ["system_admin", "department_head", "schedule_coordinator", "department_officer", "schedule_creator", "student"];
    if (typeof name !== "string" || !name.trim() || typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || name.length > 120 || typeof password !== "string" || password.length < 12 || !allowed.includes(campusRole)) return reply({ error: "أدخل الاسم والبريد وكلمة مرور من ١٢ حرفًا واختر دورًا صحيحًا." }, 400);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير متاحة." }, 503);
    if (["department_head", "schedule_coordinator", "department_officer", "schedule_creator"].includes(campusRole) && !current.schedule.departments.some((department) => department.id === departmentId)) return reply({ error: "اختر قسمًا صحيحًا لهذا الدور." }, 400);
    // A creator carries the years he builds; the department officer covers the whole
    // department and carries none.
    const scheduleYears = campusRole === "schedule_creator" ? normalizeYears(body.scheduleYears) : null;
    if (campusRole === "schedule_creator" && !scheduleYears) return reply({ error: "اختر سنة واحدة على الأقل من الأولى إلى الرابعة لمنشئ الجدول." }, 400);
    if (campusRole === "student") {
      const group = current.schedule.groups.find((item) => item.id === groupId);
      if (!group || group.departmentId !== departmentId) return reply({ error: "اختر قسمًا ومجموعة دراسية متطابقين." }, 400);
    }
    if (["department_head", "schedule_coordinator"].includes(campusRole)) {
      const { data: duplicate } = await admin.from("campus_profiles").select("id").eq("campus_role", campusRole).eq("department_id", departmentId).eq("active", true).maybeSingle();
      if (duplicate) return reply({ error: "يوجد بالفعل حساب نشط بهذا الدور لهذا القسم." }, 409);
    }
    const normalizedEmail = email.trim().toLowerCase();
    const { data: created, error: createError } = await admin.auth.admin.createUser({ email: normalizedEmail, password, email_confirm: true, user_metadata: { full_name: name.trim() } });
    if (createError || !created.user) return reply({ error: /already|registered|exists/i.test(createError?.message ?? "") ? "هذا البريد مسجل بالفعل." : "تعذر إنشاء الحساب. تأكد من البيانات." }, 400);
    const { error: profileError } = await admin.from("campus_profiles").insert({ id: created.user.id, email: normalizedEmail, display_name: name.trim(), campus_role: campusRole, department_id: departmentId ?? null, group_id: groupId ?? null, active: true, ...(scheduleYears ? { schedule_years: scheduleYears } : {}) });
    if (profileError) {
      await admin.auth.admin.deleteUser(created.user.id);
      // 23514 is the role check constraint: the two schedule-chain roles exist in
      // the code but not in the database until the prepared migration is applied.
      if (profileError.code === "23514") return reply({ error: "هذا الدور غير مفعّل بعد على قاعدة البيانات." }, 409);
      return reply({ error: profileError.code === "23505" ? "هذا الدور مسجل بالفعل لهذا القسم." : "تعذر حفظ صلاحية الحساب." }, 409);
    }
    await audit(authUser.id, "account-create", `${normalizedEmail}:${campusRole}`);
    return reply({ created: true, user: { id: created.user.id, name: name.trim(), email: normalizedEmail, campusRole, departmentId: departmentId ?? null, groupId: groupId ?? null } }, 201);
  }

  if (action === "account-update") {
    const id = typeof body.id === "string" ? body.id : "";
    // The only thing a department officer may change is the years of a creator in
    // his own department; everything else on this action stays admin-only.
    const yearsOnly = body.scheduleYears !== undefined && body.password === undefined && body.confirmEmail === undefined && body.resendConfirmation === undefined && body.active === undefined;
    if (!hasRole(profile, "system_admin") && !(yearsOnly && hasRole(profile, "department_officer"))) return reply({ error: "هذه العملية لمسؤول النظام فقط." }, 403);
    if (!id) return reply({ error: "طلب غير مكتمل." }, 400);
    if (body.scheduleYears !== undefined) {
      const years = normalizeYears(body.scheduleYears);
      if (!years) return reply({ error: "اختر سنة واحدة على الأقل من الأولى إلى الرابعة." }, 400);
      const { data: target } = await admin.from("campus_profiles").select("id,campus_role,department_id").eq("id", id).maybeSingle();
      const row = target as { id: string; campus_role: string; department_id: string | null } | null;
      if (!row) return reply({ error: "الحساب غير موجود." }, 404);
      if (row.campus_role !== "schedule_creator") return reply({ error: "السنوات تُسند لمنشئ الجدول فقط." }, 409);
      if (profile.campus_role === "department_officer" && row.department_id !== profile.department_id) return reply({ error: "هذا المنشئ خارج قسمك." }, 403);
      const { error } = await admin.from("campus_profiles").update({ schedule_years: years }).eq("id", id);
      if (error) return reply({ error: "تعذر تحديث سنوات المنشئ." }, 400);
      await audit(authUser.id, "account-years", `${id}:${years.join(",")}`);
    }
    if (typeof body.password === "string") {
      if (body.password.length < 12 || body.password.length > 128) return reply({ error: "كلمة المرور ١٢ حرفًا على الأقل." }, 400);
      const { error } = await admin.auth.admin.updateUserById(id, { password: body.password });
      if (error) return reply({ error: "تعذر تغيير كلمة المرور." }, 400);
      await audit(authUser.id, "account-password-reset", id);
    }
    if (body.confirmEmail === true) {
      // BE-01: a student whose confirmation email never arrived must not be locked
      // out forever. The admin confirms the address after checking who they are.
      const { error } = await admin.auth.admin.updateUserById(id, { email_confirm: true });
      if (error) return reply({ error: "تعذر تأكيد البريد." }, 400);
      await audit(authUser.id, "account-email-confirm", id);
    }
    if (body.resendConfirmation === true) {
      const { data: target } = await admin.from("campus_profiles").select("email").eq("id", id).maybeSingle();
      const email = (target as any)?.email;
      if (!email) return reply({ error: "الحساب غير موجود." }, 404);
      const { error } = await mailer.auth.resend({ type: "signup", email });
      if (error) return reply({ error: `تعذر إرسال رسالة التأكيد: ${error.message}` }, 400);
      await audit(authUser.id, "account-email-resend", id);
    }
    if (typeof body.active === "boolean") {
      if (id === authUser.id && !body.active) return reply({ error: "لا يمكنك تعطيل حسابك." }, 409);
      const { error } = await admin.from("campus_profiles").update({ active: body.active }).eq("id", id);
      if (error) return reply({ error: "تعذر تحديث الحساب." }, 400);
      await audit(authUser.id, body.active ? "account-enable" : "account-disable", id);
    }
    return reply({ updated: true });
  }

  if (action === "schedule-get") {
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const today = cairoToday();
    current.schedule.rooms = current.schedule.rooms.map((room) => room.maintenance?.length ? { ...room, state: room.maintenance.some((entry) => entry.startDate <= today && entry.endDate >= today) ? "maintenance" : "available" } : room);
    // A session only runs online while its room is closed: the moment the room
    // is usable again it comes back to it, without anyone having to remember.
    for (const session of current.schedule.sessions as any[]) {
      if (!session.online?.fromRoomId) continue;
      const original = current.schedule.rooms.find((room) => room.id === session.online.fromRoomId);
      if (!original || !roomClosedFor(original, session.day, today)) {
        session.roomId = session.online.fromRoomId;
        delete session.online;
      }
    }
    if (profile.campus_role === "student") {
      const sessions = current.schedule.sessions.filter((item) => item.status === "published" && item.departmentId === profile.department_id && item.groupId === profile.group_id);
      const used = new Set(sessions.map((item) => item.roomId));
      const slim: any = { ...current.schedule, sessions, rooms: current.schedule.rooms.filter((room) => used.has(room.id)).map((room: any) => ({ id: room.id, name: room.name, building: room.building })), departments: current.schedule.departments.filter((d: any) => d.id === profile.department_id), groups: current.schedule.groups.filter((g: any) => g.id === profile.group_id) };
      return reply({ ...slim, storage: "supabase", version: current.version });
    }
    else if (profile.campus_role === "department_head") current.schedule.sessions = current.schedule.sessions.filter((item) => item.departmentId === profile.department_id);
    return reply({ ...current.schedule, storage: "supabase", version: current.version });
  }

  if (action === "history-list") {
    if (profile.campus_role !== "system_admin") return reply({ error: "سجل نسخ الجدول لمسؤول النظام فقط." }, 403);
    const { data, error } = await admin.from("campus_schedule_history")
      .select("id,version,new_version,action,created_at,actor,session_count")
      .order("created_at", { ascending: false }).limit(30);
    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") return reply({ versions: [], available: false, message: "سجل النسخ غير مفعل بعد: لم تطبق ترحيلة قاعدة البيانات." });
      return reply({ error: "تعذر قراءة سجل النسخ." }, 503);
    }
    const actorIds = [...new Set((data ?? []).map((row: any) => row.actor).filter(Boolean))] as string[];
    const names = actorIds.length ? await admin.from("campus_profiles").select("id,display_name").in("id", actorIds) : { data: [] as any[] };
    const byId = new Map(((names.data ?? []) as any[]).map((row: any) => [row.id, row.display_name]));
    const versions = (data ?? []).map((row: any) => ({ id: row.id, version: row.version, newVersion: row.new_version, action: row.action, createdAt: row.created_at, actor: row.actor ? byId.get(row.actor) ?? "مسؤول" : "النظام", sessionCount: row.session_count }));
    const current = await readSchedule();
    return reply({ versions, available: true, currentVersion: current?.version ?? null });
  }

  if (action === "history-restore") {
    if (profile.campus_role !== "system_admin") return reply({ error: "الرجوع إلى نسخة سابقة لمسؤول النظام فقط." }, 403);
    const historyId = typeof body.historyId === "string" ? body.historyId : "";
    const expectedVersion = Number(body.expectedVersion);
    if (!historyId || !Number.isInteger(expectedVersion)) return reply({ error: "طلب الرجوع غير مكتمل." }, 400);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    // The page sends the version it was looking at: if the schedule moved on,
    // the restore is refused instead of overwriting someone else's change.
    if (current.version !== expectedVersion) return reply({ error: "تغير الجدول منذ فتح الصفحة. حدثها ثم أعد المحاولة." }, 409);
    const { data: row, error } = await admin.from("campus_schedule_history").select("snapshot,version").eq("id", historyId).maybeSingle();
    if (error || !row) return reply({ error: "النسخة المطلوبة غير موجودة." }, 404);
    const snapshot = row.snapshot as any;
    const invalid = validateSchedule(snapshot);
    if (invalid) return reply({ error: `النسخة المحفوظة غير صالحة: ${invalid}` }, 400);
    const saved = await saveSchedule(authUser.id, current.version, snapshot as Schedule, { previous: current.schedule, action: "schedule-restore" });
    if (!saved) return reply({ error: "تغير الجدول أثناء الرجوع. حدث الصفحة ثم أعد المحاولة." }, 409);
    const logged = await audit(authUser.id, "schedule-restore", `الرجوع إلى النسخة ${row.version} (${historyId})`);
    return reply({ saved: true, version: current.version + 1, ...(logged ? {} : { warning: "تم الرجوع، لكن سجل التغييرات لم يكتب. أبلغ مسؤول النظام." }) });
  }

  if (action === "history-export") {
    if (profile.campus_role !== "system_admin") return reply({ error: "تصدير نسخة احتياطية لمسؤول النظام فقط." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const logged = await audit(authUser.id, "schedule-export", `النسخة ${current.version}`);
    return reply({ version: current.version, exportedAt: new Date().toISOString(), schedule: current.schedule, ...(logged ? {} : { warning: "تم التصدير، لكن سجل التغييرات لم يكتب." }) });
  }

  if (action === "schedule-save") {
    if (!canEditSchedule({ role: profile.campus_role, sameDepartment: true, coversYear: true }).allowed) return reply({ error: "ليس لديك صلاحية تعديل الجداول." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const invalid = validateSchedule(body, await catalogIds());
    if (invalid) return reply({ error: invalid }, 400);
    let next: Schedule;
    // A save must never take a published appointment off the student portal
    // (brief phase 1, item 7). Anything that changes a published appointment is
    // reported back to the caller so the screen can warn and log it.
    const publishedEdits: { id: string; title: string }[] = [];
    if (profile.campus_role !== "system_admin") {
      const dept = profile.department_id;
      if (!dept) return reply({ error: "حسابك غير مرتبط بقسم." }, 403);
      // Everyone below the system admin edits inside his own department only, and a
      // creator only inside the years the department officer gave him. Rooms, groups
      // and maintenance always come from the server.
      const years = profile.campus_role === "schedule_creator" ? (profile.schedule_years ?? []) : null;
      const groupYear = new Map(current.schedule.groups.map((group) => [group.id, group.year]));
      const inScope = (item: any) => item.departmentId === dept && (years === null || years.includes(groupYear.get(item.groupId ?? "") ?? -1));
      const theirs = current.schedule.sessions.filter((item) => !inScope(item));
      const attemptedOthers = body.sessions.filter((item: any) => !inScope(item));
      if (JSON.stringify(theirs) !== JSON.stringify(attemptedOthers)) return reply({ error: years === null ? "يمكنك تعديل جدول قسمك فقط." : "يمكنك تعديل المواعيد داخل سنواتك المسندة فقط." }, 403);
      // Untouched sessions keep their status. Only new or edited ones go back to draft.
      const oldById = new Map(current.schedule.sessions.map((item: any) => [item.id, item]));
      const strip = (item: any) => JSON.stringify({ ...item, status: undefined, submittedBy: undefined, approvedBy: undefined, note: undefined });
      const mineRaw = body.sessions.filter((item: any) => inScope(item)).map((item: any) => {
        const old: any = oldById.get(item.id);
        if (old && inScope(old) && strip(old) === strip(item)) return old;
        return { ...item, status: "draft", submittedBy: undefined, approvedBy: undefined };
      });
      const guarded = applyPublishedProtection(current.schedule.sessions.filter(inScope) as any[], mineRaw as any[]);
      publishedEdits.push(...guarded.publishedEdits);
      const mine = guarded.sessions;
      const combined = [...theirs, ...mine];
      const serverView = { ...current.schedule, sessions: combined };
      const invalidMine = validateSchedule(serverView);
      if (invalidMine) return reply({ error: invalidMine }, 400);
      const issue = mine.flatMap((session: any) => findIssues(session, combined, current.schedule.rooms).map((message: string) => ({ session: session.title, message })))[0];
      if (issue) return reply({ error: "لا يمكن حفظ موعد يتعارض مع حجز أو صيانة.", conflicts: [issue] }, 409);
      next = { ...current.schedule, sessions: combined } as Schedule;
    } else {
      const issue = body.sessions.flatMap((session: any) => findIssues(session, body.sessions.filter((other: any) => other.id !== session.id), body.rooms).map((message: string) => ({ session: session.title, message })))[0];
      if (issue) return reply({ error: "أصلح تعارضات الجدول قبل الحفظ.", conflicts: [issue] }, 409);
      const invalidPublish = body.sessions.some((session: any) => session.status === "published" && !["approved", "published"].includes(current.schedule.sessions.find((old) => old.id === session.id)?.status ?? ""));
      if (invalidPublish) return reply({ error: "يجب اعتماد الجدول من رئيس القسم قبل نشره." }, 409);
      const guardedAdmin = applyPublishedProtection(current.schedule.sessions as any[], body.sessions as any[]);
      publishedEdits.push(...guardedAdmin.publishedEdits);
      next = { ...body, sessions: guardedAdmin.sessions, weekAnchor: (current.schedule as any).weekAnchor } as Schedule;
    }
    // Repeated classes are reported back to the coordinator, never blocked
    // (owner decision, remediation brief section 6 rule 4).
    // findWarnings returns the warning text itself; mapping .message here used to
    // produce [undefined], so the coordinator was told "1 warning: undefined".
    const warnings = [...new Set(next.sessions.flatMap((session: any) => findWarnings(session, next.sessions.filter((other: any) => other.id !== session.id))))];
    const saved = await saveSchedule(authUser.id, current.version, next, { previous: current.schedule, action: "schedule-save" });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    let auditLogged = true;
    try {
      const before = new Map(current.schedule.sessions.map((item: any) => [item.id, item]));
      const after = new Map((next.sessions as any[]).map((item: any) => [item.id, item]));
      const label = (item: any) => `${item.title} (${item.groupId ?? item.departmentId}, يوم ${item.day}، ${item.start}-${item.end}، ${item.roomId})`;
      const keyOf = (item: any) => JSON.stringify({ ...item, status: undefined, submittedBy: undefined, approvedBy: undefined, note: undefined });
      const added = (next.sessions as any[]).filter((item: any) => !before.has(item.id));
      const removed = current.schedule.sessions.filter((item: any) => !after.has(item.id));
      const edited = (next.sessions as any[]).filter((item: any) => before.has(item.id) && keyOf(before.get(item.id)) !== keyOf(item));
      // Every change is recorded, in batches, plus one operation row that says
      // what the save as a whole did. The old code stopped at 20 rows per kind
      // and wrote "extra changes" instead, which made a 200-row import unreadable.
      const rows = [
        ...added.map((item: any) => ({ action: "session-add", target: label(item) })),
        ...removed.map((item: any) => ({ action: "session-delete", target: label(item) })),
        ...edited.map((item: any) => ({ action: "session-edit", target: label(item) })),
        ...publishedEdits.map((item) => ({ action: "session-published-edit", target: `${item.title} (${item.id})` })),
        { action: "schedule-save", target: `النسخة ${current.version}: +${added.length} / -${removed.length} / ~${edited.length} من ${next.sessions.length} موعدًا` },
      ];
      auditLogged = await auditMany(authUser.id, rows);
    } catch (cause) {
      console.error("campus-api: change log failed", cause instanceof Error ? cause.message : String(cause));
      auditLogged = false;
    }
    return reply({ saved: true, storage: "supabase", ...(warnings.length ? { warnings } : {}), ...(publishedEdits.length ? { publishedEdits } : {}), ...(auditLogged ? {} : { warning: "تم حفظ الجدول، لكن سجل التغييرات لم يُكتب بالكامل. أبلغ مسؤول النظام." }) });
  }

  if (action === "session-online") {
    // Owner decision (brief section 6 rule 2): a closed room takes no bookings,
    // but the lecture still happens online, and only the system admin may switch it.
    if (!hasRole(profile, "system_admin")) return reply({ error: "تحويل الموعد أونلاين لمسؤول النظام فقط." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const sessionId = String(body.sessionId ?? "");
    const online = body.online === true;
    const sessions = current.schedule.sessions as any[];
    const target = sessions.find((session) => session.id === sessionId);
    if (!target) return reply({ error: "الموعد غير موجود." }, 404);
    const today = cairoToday();
    if (online) {
      const originalId = target.online?.fromRoomId ?? target.roomId;
      const original = current.schedule.rooms.find((room) => room.id === originalId);
      if (!original) return reply({ error: "قاعة الموعد غير موجودة." }, 400);
      if (!current.schedule.rooms.some((room) => room.id === ONLINE_ROOM_ID)) return reply({ error: "قاعة «Online» غير موجودة في الجدول." }, 400);
      if (!roomClosedFor(original, target.day, today)) return reply({ error: `قاعة ${original.name} مفتوحة، فالموعد لا يحتاج أونلاين.` }, 409);
      target.online = { fromRoomId: originalId, since: today };
      target.roomId = ONLINE_ROOM_ID;
    } else {
      if (!target.online?.fromRoomId) return reply({ error: "الموعد ليس أونلاين أصلًا." }, 409);
      target.roomId = target.online.fromRoomId;
      delete target.online;
    }
    const saved = await saveSchedule(authUser.id, current.version, current.schedule, { previous: current.schedule, action: "session-online" });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    await audit(authUser.id, online ? "session-online" : "session-onsite", target.title);
    return reply({ saved: true, online, roomId: target.roomId });
  }

  if (action === "settings-save") {
    if (profile.campus_role !== "system_admin") return reply({ error: "تعديل الإعدادات لمسؤول النظام فقط." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const next = { ...current.schedule } as any;
    if (body.weekAnchor !== undefined) {
      const anchor = String(body.weekAnchor ?? "");
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(anchor) ? new Date(`${anchor}T00:00:00Z`) : null;
      if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== anchor || anchor < "2020-01-01" || anchor > "2100-01-01") return reply({ error: "تاريخ بداية الأسبوع الأول غير صالح." }, 400);
      next.weekAnchor = anchor;
    }
    if (body.windowStart !== undefined || body.windowEnd !== undefined) {
      const start = Number(body.windowStart ?? resolveWindow(next).start);
      const end = Number(body.windowEnd ?? resolveWindow(next).end);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || end <= start) return reply({ error: "نافذة المواعيد غير صالحة: النهاية بعد البداية، وآخر ساعة 24." }, 400);
      next.window = { start, end };
    }
    // A narrower window does not rewrite existing sessions; it only reports how
    // many now sit outside it, so the admin sees the consequence before saving more.
    const window = resolveWindow(next);
    const outside = (next.sessions as any[]).filter((session) => session.start < window.start || session.end > window.end).length;
    const saved = await saveSchedule(authUser.id, current.version, next as Schedule, { previous: current.schedule, action: "settings-save" });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    await audit(authUser.id, "settings-save", `${next.weekAnchor ?? ""} · نافذة ${window.start}-${window.end}`);
    return reply({ saved: true, weekAnchor: next.weekAnchor, window, outside });
  }

  if (action === "schedule-transition") {
    const { transition, sessionIds, note } = body;
    if (!TRANSITIONS.includes(transition)) return reply({ error: "طلب اعتماد غير مكتمل." }, 400);
    if (!Array.isArray(sessionIds) || !sessionIds.length) return reply({ error: "طلب اعتماد غير مكتمل." }, 400);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const selected = current.schedule.sessions.filter((item) => sessionIds.includes(item.id));
    if (selected.length !== sessionIds.length) return reply({ error: "بعض المواعيد غير موجودة في الجدول." }, 409);
    const groupYear = new Map(current.schedule.groups.map((group) => [group.id, group.year]));
    const years = profile.campus_role === "schedule_creator" ? (profile.schedule_years ?? []) : null;
    // A head can hand the approve step to a colleague for a bounded period. Only
    // the rows that cover today count, and only for the department they name.
    let delegated = new Set<string>();
    if (transition === "approve" && profile.campus_role !== "system_admin") {
      const { data: rows } = await admin.from("campus_delegations").select("department_id,starts_on,ends_on,active").eq("delegate_id", authUser.id).eq("active", true);
      delegated = delegatedDepartments((rows ?? []) as any[], cairoToday());
    }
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
        coversYear: years === null ? true : years.includes(groupYear.get(session.groupId ?? "") ?? -1),
        delegatedApprove: delegated.has(session.departmentId),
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
    const next = { ...current.schedule, sessions } as Schedule;
    const saved = await saveSchedule(authUser.id, current.version, next, { previous: current.schedule, action: `schedule-${transition}` });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    const transitionLogged = await audit(authUser.id, `schedule-${transition}`, `${selected.length} مواعيد: ${selected.slice(0, 3).map((item) => item.title).join("، ")}${selected.length > 3 ? "…" : ""}`);
    // Notifications are best effort: a failed insert never undoes a saved step.
    let notified = 0;
    try {
      const audience = NOTIFY_AUDIENCE[transition as string];
      if (audience) {
        const { data: people } = await admin.from("campus_profiles").select("id,campus_role,department_id,active").in("campus_role", audience.roles);
        const recipients = recipientsOf((people ?? []) as any[], transition as string, selected[0].departmentId, authUser.id);
        if (recipients.length) {
          const text = notificationFor(transition as string, selected.length, profile.display_name, typeof note === "string" ? note : undefined);
          const { error: notifyError } = await admin.from("campus_notifications").insert(recipients.map((recipient) => ({
            recipient_id: recipient, actor_id: authUser.id, actor_name: profile.display_name,
            kind: transition, department_id: selected[0].departmentId, count: selected.length, title: text.title, body: text.body,
          })));
          if (notifyError) console.error("campus-api: notification insert failed", transition, notifyError.message);
          else notified = recipients.length;
        }
      }
    } catch (error) {
      console.error("campus-api: notification step failed", error);
    }
    // Email goes to the same people the notification names, plus the students of
    // the groups a publish touches. It is best effort in the same way: a mail
    // failure is counted and logged, and never undoes the step that saved.
    let emailed = 0;
    try {
      if (mailConfigured()) {
        const groups = [...new Set(selected.map((item) => item.groupId).filter(Boolean))] as string[];
        const roles = [...new Set([...(NOTIFY_AUDIENCE[transition as string]?.roles ?? []), ...(transition === "publish" ? ["student"] : [])])];
        const { data: people } = await admin.from("campus_profiles").select("id,email,campus_role,department_id,group_id,active,display_name").in("campus_role", roles);
        const audience = emailAudience((people ?? []) as any[], transition as string, selected[0].departmentId, authUser.id, groups);
        if (audience.length) {
          const text = notificationFor(transition as string, selected.length, profile.display_name, typeof note === "string" ? note : undefined);
          const studentMail = audience.every((person) => person.role === "student");
          const link = studentMail ? `${portalOrigins[0]}/` : "https://maw3ed-campus-scheduler.vercel.app/";
          const label = studentMail ? "افتح جدولك" : "افتح لوحة مَوعد";
          emailed = await sendMail(audience, text.title, mailBody(text.title, text.body, link, label));
        }
      }
    } catch (error) {
      console.error("campus-api: email step failed", error);
    }
    return reply({ saved: true, action: transition, status: nextStatus, notified, emailed, ...(transitionLogged ? {} : { warning: "تم تنفيذ الخطوة، لكن سجل التغييرات لم يُكتب. أبلغ مسؤول النظام." }) });
  }

  if (action === "maintenance-create") {
    if (!hasRole(profile, "system_admin", "schedule_coordinator")) return reply({ error: "سجّل الدخول بصلاحية مسؤول النظام أو مسؤول الجدول." }, 403);
    const roomId = typeof body.roomId === "string" ? body.roomId : "";
    const startDate = typeof body.startDate === "string" ? body.startDate : "";
    const endDate = typeof body.endDate === "string" ? body.endDate : "";
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    const start = new Date(`${startDate}T00:00:00Z`); const end = new Date(`${endDate}T23:59:59Z`);
    if (!roomId || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || Number.isNaN(start.valueOf()) || Number.isNaN(end.valueOf()) || end < start || end.getTime() - start.getTime() > 366 * 86400000 || !reason) return reply({ error: "أدخل القاعة وفترة صيانة صحيحة لا تتجاوز سنة وسببًا واضحًا." }, 400);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const room = current.schedule.rooms.find((item) => item.id === roomId);
    if (!room) return reply({ error: "القاعة غير موجودة." }, 404);
    const record = { id: crypto.randomUUID(), startDate, endDate, reason, recordedBy: profile.display_name };
    const today = cairoToday();
    // The room's own note is not touched: the reason lives on the maintenance
    // record, and overwriting the note used to erase what the room said about
    // itself the first time a maintenance window was added.
    const updatedRoom = { ...room, state: startDate <= today && endDate >= today ? "maintenance" as const : "available" as const, maintenance: [...(room.maintenance ?? []), record] };
    const updated = { ...current.schedule, rooms: current.schedule.rooms.map((item) => item.id === roomId ? updatedRoom : item) } as Schedule;
    const saved = await saveSchedule(authUser.id, current.version, updated, { previous: current.schedule, action: "maintenance-create" });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    const affected = current.schedule.sessions.filter((session) => session.roomId === roomId && maintenanceMatch(record, session.day)).map((session) => ({ title: session.title, course: session.course, day: session.day, start: session.start, end: session.end, departmentId: session.departmentId }));
    return reply({ saved: true, maintenance: record, affected, warning: affected.length ? "يوجد مواعيد مسجلة على القاعة ضمن فترة الصيانة." : null }, 201);
  }

  if (action === "room-create") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "إضافة الأماكن لمسؤول النظام فقط." }, 403);
    const id = typeof body.id === "string" ? body.id.trim().toUpperCase() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const building = body.building;
    const capacity = body.capacity;
    if (!id || !name || !(await buildingAllowed(building)) || (capacity !== undefined && (!Number.isInteger(capacity) || capacity < 1 || capacity > 2000))) return reply({ error: "أدخل رقم القاعة واسمها ومبنى صحيحًا وسعة منطقية." }, 400);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    if (current.schedule.rooms.some((room) => room.id.toUpperCase() === id)) return reply({ error: "رقم القاعة مستخدم بالفعل." }, 409);
    const room = { id, name, building, capacity, state: "available" as const };
    const saved = await saveSchedule(authUser.id, current.version, { ...current.schedule, rooms: [...current.schedule.rooms, room] }, { previous: current.schedule, action: "room-create" });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    return reply({ room }, 201);
  }

  if (action === "room-update") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "تعديل بيانات الأماكن لمسؤول النظام فقط." }, 403);
    const id = typeof body.id === "string" ? body.id.trim().toUpperCase() : "";
    if (!id) return reply({ error: "حدّد القاعة المطلوب تعديلها." }, 400);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const existing = current.schedule.rooms.find((room) => room.id.toUpperCase() === id) as any;
    if (!existing) return reply({ error: "القاعة غير موجودة." }, 404);
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : existing.name;
    const building = typeof body.building === "string" ? body.building : existing.building;
    const kind = body.kind === undefined ? existing.kind : body.kind;
    let capacity: number | undefined = existing.capacity;
    if (body.capacity !== undefined) capacity = body.capacity === null || body.capacity === "" ? undefined : Number(body.capacity);
    if (name.length > 80 || !(await buildingAllowed(building)) || (kind !== undefined && !["قاعة", "معمل", "سكشن"].includes(kind)) || (capacity !== undefined && (!Number.isInteger(capacity) || capacity < 1 || capacity > 2000))) return reply({ error: "أدخل اسمًا ومبنى ونوعًا وسعة منطقية (1 إلى 2000)." }, 400);
    const updated = { ...existing, name, building, capacity, ...(kind === undefined ? {} : { kind }) };
    const saved = await saveSchedule(authUser.id, current.version, { ...current.schedule, rooms: current.schedule.rooms.map((room) => room.id.toUpperCase() === id ? updated : room) } as Schedule, { previous: current.schedule, action: "room-update" });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    return reply({ room: updated });
  }

  if (action === "department-save") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "تعديل الأقسام لمسؤول النظام فقط." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const short = typeof body.short === "string" ? body.short.trim().toUpperCase() : "";
    const color = typeof body.color === "string" ? body.color.trim() : "";
    if (name.length < 2 || name.length > 80 || !short || short.length > 8 || !/^#[0-9a-fA-F]{6}$/.test(color)) return reply({ error: "أدخل اسم القسم واختصاره ولونًا بصيغة #RRGGBB." }, 400);
    const id = typeof body.id === "string" && body.id.trim() ? body.id.trim() : name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `dept-${Date.now()}`;
    const existing = current.schedule.departments.find((item) => item.id === id);
    if (!existing && current.schedule.departments.some((item) => item.short === short)) return reply({ error: "الاختصار مستخدم لقسم آخر." }, 409);
    const department = { id, name, short, color };
    const departments = existing ? current.schedule.departments.map((item) => item.id === id ? department : item) : [...current.schedule.departments, department];
    const saved = await saveSchedule(authUser.id, current.version, { ...current.schedule, departments } as Schedule, { previous: current.schedule, action: existing ? "department-update" : "department-create" });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    return reply({ department });
  }

  if (action === "group-save") {
    if (!hasRole(profile, "system_admin", "schedule_coordinator")) return reply({ error: "تعديل المجموعات لمسؤول النظام أو مسؤول الجدول." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const departmentId = typeof body.departmentId === "string" ? body.departmentId : "";
    const year = Number(body.year);
    const section = Number(body.section);
    const bigGroup = body.bigGroup === undefined || body.bigGroup === "" ? undefined : Number(body.bigGroup);
    if (!current.schedule.departments.some((item) => item.id === departmentId) || ![1, 2, 3, 4].includes(year) || !Number.isInteger(section) || section < 1 || section > 99 || (bigGroup !== undefined && (!Number.isInteger(bigGroup) || bigGroup < 1 || bigGroup > 99))) return reply({ error: "اختر القسم والفرقة ورقم السكشن بشكل صحيح." }, 400);
    const id = typeof body.id === "string" && body.id.trim() ? body.id.trim() : `g-${departmentId}-${year}-${section}${bigGroup ? `-${bigGroup}` : ""}`;
    const existing = current.schedule.groups.find((item) => item.id === id);
    const clash = current.schedule.groups.find((item) => item.id !== id && item.departmentId === departmentId && item.year === year && item.section === section && (item.bigGroup ?? undefined) === bigGroup);
    if (clash) return reply({ error: "هذه المجموعة موجودة بالفعل في نفس القسم." }, 409);
    const label = typeof body.label === "string" && body.label.trim() ? body.label.trim().slice(0, 80) : `الفرقة ${year}${bigGroup ? ` · المجموعة الكبيرة ${bigGroup}` : ""} · سكشن ${section}`;
    const group = { id, departmentId, year: year as 1 | 2 | 3 | 4, section, ...(bigGroup ? { bigGroup } : {}), label };
    const groups = existing ? current.schedule.groups.map((item) => item.id === id ? group : item) : [...current.schedule.groups, group];
    const saved = await saveSchedule(authUser.id, current.version, { ...current.schedule, groups } as Schedule, { previous: current.schedule, action: existing ? "group-update" : "group-create" });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    return reply({ group });
  }

  if (action === "catalog-list") {
    const [lecturers, courses] = await Promise.all([
      admin.from("campus_lecturers").select("id,name,department_id,email,active").order("name"),
      admin.from("campus_courses").select("id,code,title,department_id,credits").order("code"),
    ]);
    if (lecturers.error || courses.error) return reply({ error: "تعذر تحميل المحاضرين والمقررات." }, 500);
    return reply({
      lecturers: (lecturers.data ?? []).map((row: any) => ({ id: row.id, name: row.name, departmentId: row.department_id, email: row.email, active: row.active })),
      courses: (courses.data ?? []).map((row: any) => ({ id: row.id, code: row.code, title: row.title, departmentId: row.department_id, credits: row.credits })),
    });
  }

  if (action === "lecturer-save") {
    if (!hasRole(profile, "system_admin", "schedule_coordinator")) return reply({ error: "تعديل المحاضرين لمسؤول النظام أو مسؤول الجدول." }, 403);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const departmentId = typeof body.departmentId === "string" && body.departmentId ? body.departmentId : null;
    const email = typeof body.email === "string" && body.email.trim() ? body.email.trim() : null;
    if (name.length < 2 || name.length > 120 || (email !== null && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) return reply({ error: "أدخل اسم المحاضر وبريدًا صحيحًا إن أضفته." }, 400);
    const row = { name, department_id: departmentId, email, active: body.active === false ? false : true };
    const id = typeof body.id === "string" && body.id ? body.id : null;
    const result = id
      ? await admin.from("campus_lecturers").update(row).eq("id", id).select("id,name,department_id,email,active").maybeSingle()
      : await admin.from("campus_lecturers").insert(row).select("id,name,department_id,email,active").maybeSingle();
    if (result.error) return reply({ error: result.error.code === "23505" ? "هذا الاسم مسجّل بالفعل." : "تعذر حفظ بيانات المحاضر." }, result.error.code === "23505" ? 409 : 500);
    await audit(authUser.id, id ? "lecturer-update" : "lecturer-create", name);
    return reply({ lecturer: { id: result.data?.id, name: result.data?.name, departmentId: result.data?.department_id, email: result.data?.email, active: result.data?.active } });
  }

  if (action === "course-save") {
    if (!hasRole(profile, "system_admin", "schedule_coordinator")) return reply({ error: "تعديل المقررات لمسؤول النظام أو مسؤول الجدول." }, 403);
    const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const departmentId = typeof body.departmentId === "string" && body.departmentId ? body.departmentId : null;
    const credits = body.credits === undefined || body.credits === "" || body.credits === null ? null : Number(body.credits);
    if (code.length < 2 || code.length > 20 || title.length < 2 || title.length > 160 || (credits !== null && (!Number.isInteger(credits) || credits < 1 || credits > 12))) return reply({ error: "أدخل كود المقرر واسمه وساعات معتمدة بين 1 و12." }, 400);
    const row = { code, title, department_id: departmentId, credits };
    const id = typeof body.id === "string" && body.id ? body.id : null;
    const result = id
      ? await admin.from("campus_courses").update(row).eq("id", id).select("id,code,title,department_id,credits").maybeSingle()
      : await admin.from("campus_courses").insert(row).select("id,code,title,department_id,credits").maybeSingle();
    if (result.error) return reply({ error: result.error.code === "23505" ? "كود المقرر مستخدم بالفعل." : "تعذر حفظ بيانات المقرر." }, result.error.code === "23505" ? 409 : 500);
    await audit(authUser.id, id ? "course-update" : "course-create", `${code} · ${title}`);
    return reply({ course: { id: result.data?.id, code: result.data?.code, title: result.data?.title, departmentId: result.data?.department_id, credits: result.data?.credits } });
  }

  if (action === "catalog-import") {
    if (!hasRole(profile, "system_admin", "schedule_coordinator")) return reply({ error: "استيراد الكتالوج لمسؤول النظام أو مسؤول الجدول." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const found = extractCatalog(current.schedule.sessions as any[]);
    if (body.commit !== true) return reply({ preview: true, lecturers: found.lecturers.length, courses: found.courses.length });
    const [existingLecturers, existingCourses] = await Promise.all([
      admin.from("campus_lecturers").select("name"),
      admin.from("campus_courses").select("code"),
    ]);
    const haveLecturer = new Set((existingLecturers.data ?? []).map((row: any) => String(row.name).toLowerCase()));
    const haveCourse = new Set((existingCourses.data ?? []).map((row: any) => String(row.code).toUpperCase()));
    const newLecturers = found.lecturers.filter((item) => !haveLecturer.has(item.name.toLowerCase()));
    const newCourses = found.courses.filter((item) => !haveCourse.has(item.code));
    if (newLecturers.length) {
      const { error } = await admin.from("campus_lecturers").insert(newLecturers.map((item) => ({ name: item.name, department_id: item.departmentId })));
      if (error) return reply({ error: "تعذر إضافة المحاضرين المستوردين." }, 500);
    }
    if (newCourses.length) {
      const { error } = await admin.from("campus_courses").insert(newCourses.map((item) => ({ code: item.code, title: item.title, department_id: item.departmentId })));
      if (error) return reply({ error: "تعذر إضافة المقررات المستوردة." }, 500);
    }
    await audit(authUser.id, "catalog-import", `${newLecturers.length} محاضرًا، ${newCourses.length} مقررًا`);
    return reply({ imported: true, lecturers: newLecturers.length, courses: newCourses.length });
  }

  if (action === "archive-list") {
    const { data: rows, error: rowsError } = await admin.from("campus_schedule_archive").select("id,label,semester,session_count,created_at,created_by").order("created_at", { ascending: false }).limit(50);
    if (rowsError) return reply({ error: "تعذر تحميل الأرشيف." }, 500);
    const actorIds = [...new Set((rows ?? []).map((row: any) => row.created_by).filter(Boolean))];
    const { data: people } = actorIds.length ? await admin.from("campus_profiles").select("id,display_name").in("id", actorIds) : { data: [] as any[] };
    const names = new Map((people ?? []).map((person: any) => [person.id, person.display_name]));
    return reply((rows ?? []).map((row: any) => ({ id: row.id, label: row.label, semester: row.semester, sessionCount: row.session_count, createdAt: row.created_at, createdBy: row.created_by ? names.get(row.created_by) ?? "حساب محذوف" : "النظام" })));
  }

  if (action === "archive-create") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "أرشفة الجدول لمسؤول النظام فقط." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const label = typeof body.label === "string" && body.label.trim() ? body.label.trim().slice(0, 120) : `${current.schedule.semester || "فصل"} · ${cairoToday()}`;
    const { data: row, error: insertError } = await admin.from("campus_schedule_archive").insert({ label, semester: current.schedule.semester ?? null, session_count: current.schedule.sessions.length, payload: current.schedule, created_by: authUser.id }).select("id,label,semester,session_count,created_at").maybeSingle();
    if (insertError) return reply({ error: "تعذر إنشاء نسخة الأرشيف." }, 500);
    await audit(authUser.id, "archive-create", label);
    return reply({ archive: { id: row?.id, label: row?.label, semester: row?.semester, sessionCount: row?.session_count, createdAt: row?.created_at, createdBy: profile.display_name } }, 201);
  }

  if (action === "archive-restore") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "استعادة الأرشيف لمسؤول النظام فقط." }, 403);
    const id = typeof body.id === "string" ? body.id : "";
    const { data: row, error: rowError } = await admin.from("campus_schedule_archive").select("id,label,payload").eq("id", id).maybeSingle();
    if (rowError || !row) return reply({ error: "نسخة الأرشيف غير موجودة." }, 404);
    const issue = validateSchedule(row.payload, await catalogIds());
    if (issue) return reply({ error: `نسخة الأرشيف غير صالحة: ${issue}` }, 409);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const saved = await saveSchedule(authUser.id, current.version, row.payload as Schedule, { previous: current.schedule, action: "schedule-archive-restore" });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    await audit(authUser.id, "archive-restore", row.label);
    return reply({ restored: true, label: row.label });
  }

  if (action === "archive-delete") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "حذف نسخة أرشيف لمسؤول النظام فقط." }, 403);
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return reply({ error: "حدّد النسخة المطلوب حذفها." }, 400);
    const { error: deleteError } = await admin.from("campus_schedule_archive").delete().eq("id", id);
    if (deleteError) return reply({ error: "تعذر حذف النسخة." }, 500);
    await audit(authUser.id, "archive-delete", id);
    return reply({ deleted: true });
  }

  if (action === "building-list") {
    const { data, error: listError } = await admin.from("campus_buildings").select("id,code,name,active,created_at").order("code");
    if (listError) return reply({ error: "تعذر تحميل المباني." }, 500);
    const current = await readSchedule();
    const counts = new Map<string, number>();
    for (const room of current?.schedule.rooms ?? []) counts.set(room.building, (counts.get(room.building) ?? 0) + 1);
    return reply((data ?? []).map((row: any) => ({ id: row.id, code: row.code, name: row.name, active: row.active, createdAt: row.created_at, rooms: counts.get(row.code) ?? 0 })));
  }

  if (action === "building-save") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "إدارة المباني لمسؤول النظام فقط." }, 403);
    const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!/^[A-Z0-9]{1,8}$/.test(code)) return reply({ error: "كود المبنى حرف أو حرفان وأرقام، بحد أقصى ٨ خانات." }, 400);
    if (!name || name.length > 60) return reply({ error: "اكتب اسم المبنى (٦٠ حرفًا كحد أقصى)." }, 400);
    if (code === "ONLINE") return reply({ error: "«Online» مكان افتراضي ولا يُسجَّل كمبنى." }, 400);
    const active = body.active === undefined ? true : Boolean(body.active);
    const id = typeof body.id === "string" && body.id ? body.id : null;
    const payload = { code, name, active };
    const query = id
      ? admin.from("campus_buildings").update(payload).eq("id", id).select("id,code,name,active").maybeSingle()
      : admin.from("campus_buildings").insert(payload).select("id,code,name,active").maybeSingle();
    const { data: row, error: saveError } = await query;
    if (saveError) return reply({ error: /duplicate|unique/i.test(saveError.message) ? "الكود مستخدم لمبنى آخر." : "تعذر حفظ المبنى." }, 400);
    await audit(authUser.id, id ? "building-update" : "building-create", `${code} · ${name}`);
    return reply({ building: { id: row?.id, code: row?.code, name: row?.name, active: row?.active } });
  }

  if (action === "building-delete") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "حذف المباني لمسؤول النظام فقط." }, 403);
    const id = typeof body.id === "string" ? body.id : "";
    const { data: row } = await admin.from("campus_buildings").select("code").eq("id", id).maybeSingle();
    if (!row) return reply({ error: "المبنى غير موجود." }, 404);
    const current = await readSchedule();
    const used = (current?.schedule.rooms ?? []).filter((room) => room.building === row.code).length;
    if (used) return reply({ error: `لا يمكن حذف مبنى فيه ${used} قاعة. انقل القاعات أولًا.` }, 409);
    const { error: deleteError } = await admin.from("campus_buildings").delete().eq("id", id);
    if (deleteError) return reply({ error: "تعذر حذف المبنى." }, 500);
    await audit(authUser.id, "building-delete", row.code);
    return reply({ deleted: true });
  }

  if (action === "calendar-list") {
    const { data, error: listError } = await admin.from("campus_calendar_days").select("id,day,kind,label,note,created_at").order("day");
    if (listError) return reply({ error: "تعذر تحميل التقويم الأكاديمي." }, 500);
    return reply((data ?? []).map((row: any) => ({ id: row.id, day: row.day, kind: row.kind, label: row.label, note: row.note, createdAt: row.created_at })));
  }

  if (action === "calendar-save") {
    if (!hasRole(profile, "system_admin", "schedule_coordinator")) return reply({ error: "تعديل التقويم الأكاديمي لمسؤول النظام أو منسق الجدول." }, 403);
    const day = typeof body.day === "string" ? body.day.trim() : "";
    const kind = typeof body.kind === "string" ? body.kind : "";
    const label = typeof body.label === "string" ? body.label.trim() : "";
    const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 300) : null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) return reply({ error: "اختر تاريخًا صحيحًا." }, 400);
    if (!["holiday", "closure", "exam"].includes(kind)) return reply({ error: "اختر نوع اليوم: عطلة أو إغلاق أو امتحانات." }, 400);
    if (!label || label.length > 80) return reply({ error: "اكتب اسمًا لليوم (٨٠ حرفًا كحد أقصى)." }, 400);
    const { data: row, error: saveError } = await admin.from("campus_calendar_days")
      .upsert({ day, kind, label, note, created_by: authUser.id }, { onConflict: "day" })
      .select("id,day,kind,label,note").maybeSingle();
    if (saveError) return reply({ error: "تعذر حفظ اليوم." }, 500);
    await audit(authUser.id, "calendar-save", `${day} · ${label}`);
    return reply({ day: { id: row?.id, day: row?.day, kind: row?.kind, label: row?.label, note: row?.note } });
  }

  if (action === "calendar-delete") {
    if (!hasRole(profile, "system_admin", "schedule_coordinator")) return reply({ error: "حذف أيام التقويم لمسؤول النظام أو منسق الجدول." }, 403);
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return reply({ error: "حدّد اليوم المطلوب حذفه." }, 400);
    const { data: row } = await admin.from("campus_calendar_days").select("day,label").eq("id", id).maybeSingle();
    if (!row) return reply({ error: "اليوم غير موجود." }, 404);
    const { error: deleteError } = await admin.from("campus_calendar_days").delete().eq("id", id);
    if (deleteError) return reply({ error: "تعذر حذف اليوم." }, 500);
    await audit(authUser.id, "calendar-delete", `${row.day} · ${row.label}`);
    return reply({ deleted: true });
  }

  if (action === "delegation-list") {
    const isAdmin = hasRole(profile, "system_admin");
    if (!isAdmin && profile.campus_role !== "department_head") return reply({ error: "التفويض لرئيس القسم أو مسؤول النظام." }, 403);
    let query = admin.from("campus_delegations").select("id,department_id,delegator_id,delegate_id,starts_on,ends_on,active,note,created_at").order("starts_on", { ascending: false });
    if (!isAdmin) query = query.eq("delegator_id", authUser.id);
    const { data: rows, error: listError } = await query;
    if (listError) return reply({ error: "تعذر تحميل التفويضات." }, 500);
    const ids = [...new Set((rows ?? []).flatMap((row: any) => [row.delegator_id, row.delegate_id]))];
    const { data: people } = ids.length ? await admin.from("campus_profiles").select("id,display_name,email,campus_role,department_id").in("id", ids) : { data: [] as any[] };
    const byId = new Map((people ?? []).map((person: any) => [person.id, person]));
    const current = await readSchedule();
    return reply({
      today: cairoToday(),
      delegations: (rows ?? []).map((row: any) => ({
        id: row.id, departmentId: row.department_id, startsOn: row.starts_on, endsOn: row.ends_on, active: row.active, note: row.note,
        delegator: byId.get(row.delegator_id)?.display_name ?? "حساب محذوف",
        delegate: byId.get(row.delegate_id)?.display_name ?? "حساب محذوف",
        delegateEmail: byId.get(row.delegate_id)?.email ?? "",
      })),
      colleagues: (current?.schedule.departments ?? []).length && isAdmin
        ? (people ?? []).map((person: any) => ({ id: person.id, name: person.display_name, email: person.email, departmentId: person.department_id, role: person.campus_role }))
        : [],
    });
  }

  if (action === "delegation-save") {
    const isAdmin = hasRole(profile, "system_admin");
    if (!isAdmin && profile.campus_role !== "department_head") return reply({ error: "التفويض لرئيس القسم أو مسؤول النظام." }, 403);
    const email = typeof body.delegateEmail === "string" ? body.delegateEmail.trim().toLowerCase() : "";
    const startsOn = typeof body.startsOn === "string" ? body.startsOn.trim() : "";
    const endsOn = typeof body.endsOn === "string" ? body.endsOn.trim() : "";
    const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 200) : null;
    const departmentId = isAdmin && typeof body.departmentId === "string" && body.departmentId ? body.departmentId : (profile.department_id ?? "");
    if (!departmentId) return reply({ error: "حدّد القسم." }, 400);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn) || !/^\d{4}-\d{2}-\d{2}$/.test(endsOn) || endsOn < startsOn) return reply({ error: "اختر تاريخ بداية ونهاية صحيحين." }, 400);
    if (endsOn < cairoToday()) return reply({ error: "تاريخ النهاية مضى بالفعل." }, 400);
    const days = Math.round((Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${startsOn}T00:00:00Z`)) / 86400000) + 1;
    if (days > 120) return reply({ error: "أقصى مدة للتفويض ١٢٠ يومًا." }, 400);
    const { data: person } = await admin.from("campus_profiles").select("id,display_name,email,campus_role,department_id,active").eq("email", email).maybeSingle();
    if (!person) return reply({ error: "لا يوجد حساب بهذا البريد." }, 404);
    if (!person.active) return reply({ error: "هذا الحساب غير مفعّل." }, 400);
    if (person.campus_role === "student") return reply({ error: "لا يمكن تفويض الاعتماد لطالب." }, 400);
    if (person.department_id !== departmentId) return reply({ error: "المفوَّض لازم يكون في نفس القسم." }, 400);
    if (person.id === authUser.id) return reply({ error: "لا يمكن تفويض نفسك." }, 400);
    const { data: row, error: saveError } = await admin.from("campus_delegations").insert({
      department_id: departmentId, delegator_id: authUser.id, delegate_id: person.id, starts_on: startsOn, ends_on: endsOn, note, created_by: authUser.id, active: true,
    }).select("id,department_id,starts_on,ends_on,active").maybeSingle();
    if (saveError) return reply({ error: "تعذر حفظ التفويض." }, 500);
    await audit(authUser.id, "delegation-create", `${person.display_name} · ${startsOn} → ${endsOn}`);
    return reply({ delegation: { id: row?.id, departmentId: row?.department_id, startsOn: row?.starts_on, endsOn: row?.ends_on, delegate: person.display_name } }, 201);
  }

  if (action === "delegation-cancel") {
    const id = typeof body.id === "string" ? body.id : "";
    const { data: row } = await admin.from("campus_delegations").select("id,delegator_id,delegate_id,department_id").eq("id", id).maybeSingle();
    if (!row) return reply({ error: "التفويض غير موجود." }, 404);
    if (!hasRole(profile, "system_admin") && row.delegator_id !== authUser.id) return reply({ error: "إلغاء التفويض لصاحبه أو لمسؤول النظام." }, 403);
    const { error: cancelError } = await admin.from("campus_delegations").update({ active: false }).eq("id", id);
    if (cancelError) return reply({ error: "تعذر إلغاء التفويض." }, 500);
    await audit(authUser.id, "delegation-cancel", id);
    return reply({ cancelled: true });
  }

  return reply({ error: "الإجراء غير معروف." }, 404);
}

// The allow-origin header is decided per request: only the college's own
// origins get one, everything else gets no header and the browser blocks it.
export function withCors(request: Request, response: Response) {
  const origin = request.headers.get("origin");
  const headers = new Headers(response.headers);
  headers.delete("access-control-allow-origin");
  if (origin && officialOrigins.has(origin)) headers.set("access-control-allow-origin", origin);
  headers.set("vary", "Origin");
  return new Response(response.body, { status: response.status, headers });
}
