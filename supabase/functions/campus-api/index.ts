import { createClient, type User } from "npm:@supabase/supabase-js@2.118.0";
import { emptySchedule } from "./baseline.ts";
import type { Schedule } from "./baseline.ts";
import { resolveWindow } from "./rules.ts";
import { SCHEDULE_RULES } from "./rules.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
const legacyServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const secretKeyMap = Deno.env.get("SUPABASE_SECRET_KEYS");
const secretKey = (secretKeyMap ? JSON.parse(secretKeyMap).default : undefined) ?? legacyServiceKey;
if (!supabaseUrl || !publishableKey || !secretKey) throw new Error("Supabase function service configuration is missing.");
// The first administrator's address is configuration, never code: it lives in the
// function's secrets as INITIAL_ADMIN_EMAIL and is compared on the server only.
const initialAdminEmail = (Deno.env.get("INITIAL_ADMIN_EMAIL") ?? "").trim().toLowerCase();

const mailer = createClient(supabaseUrl, publishableKey, { auth: { autoRefreshToken: false, persistSession: false } });
const portalOrigins = ["https://maw3ed-student-portal.vercel.app"];
const admin = createClient(supabaseUrl, secretKey, { auth: { autoRefreshToken: false, persistSession: false } });
// Only the college's own applications may call this function from a browser.
// The allow-origin header is set per request in withCors(), so a page on any
// other site gets no header and the browser refuses to hand it the response.
const officialOrigins = new Set([
  "https://maw3ed-campus-scheduler.vercel.app",
  "https://maw3ed-student-portal.vercel.app",
  ...(Deno.env.get("EXTRA_ALLOWED_ORIGINS") ?? "").split(",").map((value) => value.trim()).filter(Boolean),
]);
const corsHeaders = {
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
};

type Role = "system_admin" | "department_head" | "schedule_coordinator" | "student";
type Profile = { id: string; email: string; display_name: string; campus_role: Role; department_id: string | null; group_id: string | null; active: boolean };


const encoder = new TextEncoder();
type KeySet = { aes: CryptoKey; hmac: CryptoKey };
let legacyKeys: KeySet | null = null;
let currentKeys: KeySet | null = null;

function secretBytes() {
  const raw = Deno.env.get("NATIONAL_ID_KEY");
  if (!raw) throw new Error("NATIONAL_ID_KEY missing");
  return Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
}

// v1: the secret used directly as an AES key and as an HMAC key. It is kept only
// so rows written before the split can still be read; nothing new is written
// with it.
async function legacyKeySet(): Promise<KeySet> {
  if (legacyKeys) return legacyKeys;
  const bytes = secretBytes();
  legacyKeys = {
    aes: await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]),
    hmac: await crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
  };
  return legacyKeys;
}

// v2: two independent keys derived from the same secret with HKDF, so the key
// that encrypts a national ID is not the key that signs its hash. The stored
// value carries a "v2:" prefix, which is how decryption knows which key to use.
async function currentKeySet(): Promise<KeySet> {
  if (currentKeys) return currentKeys;
  const base = await crypto.subtle.importKey("raw", secretBytes(), "HKDF", false, ["deriveKey"]);
  const salt = encoder.encode("maw3ed.national-id.v2");
  const aes = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: encoder.encode("aes-256-gcm") },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
  const hmac = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: encoder.encode("hmac-sha256") },
    base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"],
  );
  currentKeys = { aes, hmac };
  return currentKeys;
}
const b64 = (buffer: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buffer)));
async function encryptId(value: string) {
  const { aes } = await currentKeySet();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, encoder.encode(value));
  return `v2:${b64(iv)}.${b64(cipher)}`;
}
async function decryptId(value?: string | null) {
  if (!value) return "";
  try {
    const isCurrent = value.startsWith("v2:");
    const { aes } = isCurrent ? await currentKeySet() : await legacyKeySet();
    const [iv, data] = (isCurrent ? value.slice(3) : value).split(".");
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: Uint8Array.from(atob(iv), (c) => c.charCodeAt(0)) }, aes, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
    return new TextDecoder().decode(plain);
  } catch (error) { console.error("national id decrypt failed", error instanceof Error ? error.message : "unknown"); throw new Error("decrypt-failed"); }
}
// The hash is the uniqueness index for a national ID: it is compared against
// rows written years ago, so it keeps the original derivation. Moving it to the
// v2 key would stop every existing row from matching until a backfill runs, and
// that backfill needs the decryption key and an approved migration.
async function hashId(value: string) {
  const { hmac } = await legacyKeySet();
  return b64(await crypto.subtle.sign("HMAC", hmac, encoder.encode(value)));
}
function validNationalId(id: string) {
  if (!/^[23]\d{13}$/.test(id)) return false;
  const year = (id[0] === "2" ? 1900 : 2000) + Number(id.slice(1, 3));
  const month = Number(id.slice(3, 5)); const day = Number(id.slice(5, 7));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day || date > new Date()) return false;
  return ["01","02","03","04","11","12","13","14","15","16","17","18","19","21","22","23","24","25","26","27","28","29","31","32","33","34","35","88"].includes(id.slice(7, 9));
}
// Supabase's edge sits behind Cloudflare, which sets cf-connecting-ip itself (a client-sent value is rejected)
// and overwrites any client x-forwarded-for. Verified against the deployed function. Never trust the first
// x-forwarded-for entry: callers can set it where no proxy rewrites it.
function clientIp(request: Request) {
  const pick = (name: string) => {
    const v = request.headers.get(name)?.trim();
    return v && /^[0-9a-fA-F:.]{3,45}$/.test(v) ? v : null;
  };
  return pick("cf-connecting-ip") ?? pick("sb-forwarded-for") ?? "unknown";
}
// Bounded, predictable cleanup (brief PERF-03): the old version deleted at random
// with a 2% chance per request, so a quiet period could leave rows forever and a
// busy one could run the delete on every call. Now at most one cleanup every ten
// minutes, marked by a row of its own, and it never touches a fresh row.
async function cleanupRateLimit() {
  const marker = "__cleanup";
  const recent = new Date(Date.now() - 600000).toISOString();
  const { data } = await admin.from("campus_rate_limit").select("id").eq("bucket", marker).gte("created_at", recent).limit(1);
  if (data?.length) return;
  await admin.from("campus_rate_limit").insert({ bucket: marker });
  await admin.from("campus_rate_limit").delete().lt("created_at", new Date(Date.now() - 86400000).toISOString());
}

async function rateLimited(bucket: string, max: number, windowSeconds: number) {
  const since = new Date(Date.now() - windowSeconds * 1000).toISOString();
  const { count, error } = await admin.from("campus_rate_limit").select("id", { count: "exact", head: true }).eq("bucket", bucket).gte("created_at", since);
  if (error) return false;
  if ((count ?? 0) >= max) return true;
  await admin.from("campus_rate_limit").insert({ bucket });
  await cleanupRateLimit();
  return false;
}
async function recentCount(bucket: string, windowSeconds: number) {
  const { count } = await admin.from("campus_rate_limit").select("id", { count: "exact", head: true }).eq("bucket", bucket).gte("created_at", new Date(Date.now() - windowSeconds * 1000).toISOString());
  return count ?? 0;
}
// Audit writes never block the operation they describe, but a failed write is
// no longer swallowed: it is logged, and the callers that matter report it back
// to the caller as a warning instead of pretending everything was recorded.
async function audit(actor: string | null, action: string, target?: string) {
  const { error } = await admin.from("campus_audit_log").insert({ actor, action, target: target ?? null });
  if (error) console.error("campus-api: audit insert failed", action, error.message);
  return !error;
}

// One row per change, inserted in batches instead of one round trip per row, and
// without the old 20-row cap that silently dropped the rest of a bulk import.
async function auditMany(actor: string | null, rows: { action: string; target: string }[]) {
  if (!rows.length) return true;
  for (let index = 0; index < rows.length; index += 200) {
    const batch = rows.slice(index, index + 200).map((row) => ({ actor, action: row.action, target: row.target }));
    const { error } = await admin.from("campus_audit_log").insert(batch);
    if (error) {
      console.error("campus-api: audit batch failed", rows.length, error.message);
      return false;
    }
  }
  return true;
}

// Schedule history (DATA-01). The table comes from the prepared migration
// 20261205090000_schedule_history.sql. Until that migration is applied the
// insert fails with "relation does not exist"; that is detected once and
// history is then skipped, so a missing table can never break a save.
const HISTORY_KEEP = 30;
let historyTableMissing = false;

async function recordHistory(entry: { version: number; newVersion: number; snapshot: unknown; actor: string | null; action: string }) {
  if (historyTableMissing) return false;
  const sessions = Array.isArray((entry.snapshot as { sessions?: unknown[] })?.sessions) ? (entry.snapshot as { sessions: unknown[] }).sessions.length : 0;
  const { error } = await admin.from("campus_schedule_history").insert({
    version: entry.version,
    new_version: entry.newVersion,
    snapshot: entry.snapshot,
    session_count: sessions,
    actor: entry.actor,
    action: entry.action,
  });
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") {
      historyTableMissing = true;
      console.warn("campus-api: schedule history table missing; history disabled until the migration is applied");
    } else {
      console.error("campus-api: schedule history insert failed", error.message);
    }
    return false;
  }
  await pruneHistory();
  return true;
}

// Retention: keep the newest 30 snapshots. A snapshot is a full schedule, so the
// ceiling matters; 30 covers a term of edits and stays under a few megabytes.
async function pruneHistory() {
  const { data, error } = await admin.from("campus_schedule_history").select("id").order("created_at", { ascending: false }).range(HISTORY_KEEP, HISTORY_KEEP + 99);
  if (error || !data?.length) return;
  await admin.from("campus_schedule_history").delete().in("id", data.map((row) => row.id));
}
const cairoToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const tooMany = () => reply({ error: "محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى." }, 429);

function reply(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

async function getProfile(userId: string): Promise<Profile | null> {
  const { data } = await admin.from("campus_profiles").select("id,email,display_name,campus_role,department_id,group_id,active").eq("id", userId).maybeSingle();
  return data as Profile | null;
}

async function authenticatedUser(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return { error: "سجّل الدخول أولًا.", status: 401 as const };
  const identity = createClient(supabaseUrl, publishableKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await identity.auth.getUser(token);
  if (error || !data.user) return { error: "الجلسة غير صالحة. سجّل الدخول مرة أخرى.", status: 401 as const };
  return { authUser: data.user, profile: await getProfile(data.user.id), status: 200 as const };
}

function asCampusUser(authUser: User, profile: Profile) {
  return { id: authUser.id, name: profile.display_name, email: profile.email, campusRole: profile.campus_role, departmentId: profile.department_id ?? undefined, groupId: profile.group_id ?? undefined, active: profile.active };
}

function hasRole(profile: Profile | null, ...roles: Role[]) {
  return !!profile?.active && roles.includes(profile.campus_role);
}

// Registry rows carry the official name from the college roster; 'طالب' is the placeholder
// left on rows imported without a name, so those fall back to what the student typed.
function rosterName(value: unknown) {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  return name && name !== "طالب" ? name.slice(0, 120) : null;
}

type Slot = { title?: string; instructor?: string; roomId?: string; day: number; week?: number; start: number; end: number };
function weeksOverlap(a: Slot, b: Slot) {
  return !a.week || !b.week || a.week === b.week;
}
function sameClass(a: Slot, b: Slot) {
  return a.title === b.title && a.instructor === b.instructor && a.roomId === b.roomId && a.day === b.day && a.start === b.start && a.end === b.end;
}
function timesOverlap(a: Slot, b: Slot) {
  return a.day === b.day && weeksOverlap(a, b) && a.start < b.end && a.end > b.start;
}

function normalizeName(value?: string) {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

// Calendar dates only, so the weekday is read in UTC here and on the client
// (lib/conflicts.ts). The span is capped at a year, the same limit the
// maintenance form enforces.
function maintenanceMatch(record: { startDate: string; endDate: string }, weekday: number) {
  const start = Date.parse(`${record.startDate}T00:00:00Z`);
  const end = Date.parse(`${record.endDate}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return false;
  const span = Math.min(Math.floor((end - start) / 86400000), 366);
  for (let index = 0; index <= span; index += 1) if (new Date(start + index * 86400000).getUTCDay() === weekday) return true;
  return false;
}

// A repeated class for the same group is worth telling the coordinator about,
// but it never blocks a save: the college says groups are not fixed, and shared
// lectures are normal (owner decision, remediation brief section 6 rule 4).
function findWarnings(candidate: Schedule["sessions"][number], sessions: Schedule["sessions"]) {
  const warnings: string[] = [];
  for (const session of sessions) {
    if (session.id === candidate.id) continue;
    if (timesOverlap(candidate, session) && sameClass(candidate, session) && candidate.groupId && candidate.groupId === session.groupId) {
      warnings.push(`نفس المحاضرة «${session.title}» مسجلة مرتين لنفس المجموعة في ${session.start}:00–${session.end}:00.`);
    }
  }
  return warnings;
}

// The room every online session points at; it is never treated as a physical room.
const ONLINE_ROOM_ID = "Online";

// A room is closed for a session when its maintenance covers that weekday and
// today is inside the window, or when it is switched off with no window at all.
function roomClosedFor(room: Schedule["rooms"][number], day: number, today: string) {
  if (room.maintenance?.length) {
    return room.maintenance.some((record) => maintenanceMatch(record, day) && record.startDate <= today && record.endDate >= today);
  }
  return room.state === "maintenance";
}

function findIssues(candidate: Schedule["sessions"][number], sessions: Schedule["sessions"], rooms: Schedule["rooms"]) {
  const issues: string[] = [];
  const room = rooms.find((item) => item.id === candidate.roomId);
  const maintenance = room?.maintenance?.find((record) => maintenanceMatch(record, candidate.day));
  if (maintenance) issues.push(`${room?.name} ضمن الصيانة من ${maintenance.startDate} إلى ${maintenance.endDate}: ${maintenance.reason}`);
  else if (room?.state === "maintenance" && !room.maintenance?.length) issues.push(`${room.name} غير متاحة بسبب الصيانة${room.note ? `: ${room.note}` : "."}`);
  const instructor = normalizeName(candidate.instructor);
  for (const session of sessions) {
    if (session.id === candidate.id) continue;
    const when = `${session.start}:00–${session.end}:00`;
    if (!timesOverlap(candidate, session) || sameClass(candidate, session)) continue;
    if (session.roomId === candidate.roomId && candidate.roomId !== ONLINE_ROOM_ID) issues.push(`المكان محجوز لـ «${session.title}» في ${when}.`);
    if (instructor && instructor === normalizeName(session.instructor)) issues.push(`${candidate.instructor} عنده «${session.title}» في نفس الوقت ${when}.`);
    if (candidate.groupId && candidate.groupId === session.groupId) issues.push(`المجموعة عندها «${session.title}» في نفس الوقت ${when}.`);
  }
  return issues;
}

async function ensureScheduleSeed() {
  const { error } = await admin.from("campus_schedule").upsert({
    id: "current", data: emptySchedule, version: 1, updated_at: new Date().toISOString(), updated_by: null,
  }, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw error;
}

async function readSchedule() {
  let { data, error } = await admin.from("campus_schedule").select("data,version").eq("id", "current").maybeSingle();
  if (!data && !error) { await ensureScheduleSeed(); ({ data, error } = await admin.from("campus_schedule").select("data,version").eq("id", "current").maybeSingle()); }
  if (error || !data) return null;
  const schedule = data.data as any;
  if (!schedule.weekAnchor) schedule.weekAnchor = "2026-11-28";
  return { schedule: schedule as Schedule, version: Number(data.version ?? 1) };
}

async function saveSchedule(userId: string, currentVersion: number, data: Schedule, options?: { previous?: Schedule; action?: string }) {
  const { data: saved, error } = await admin.from("campus_schedule")
    .update({ data, version: currentVersion + 1, updated_at: new Date().toISOString(), updated_by: userId })
    .eq("id", "current").eq("version", currentVersion).select("version").maybeSingle();
  if (error) throw error;
  if (!saved) return false;
  // Keep what was replaced, before anyone can need it back.
  if (options?.previous) await recordHistory({ version: currentVersion, newVersion: currentVersion + 1, snapshot: options.previous, actor: userId, action: options.action ?? "schedule-save" });
  return true;
}

function validateSchedule(payload: any): string | null {
  if (!payload || !Array.isArray(payload.rooms) || !Array.isArray(payload.sessions) || !Array.isArray(payload.departments) || !Array.isArray(payload.groups)) return "بيانات الجدول غير مكتملة.";
  const ids = new Set<string>();
  const window = resolveWindow(payload);
  if (payload.sessions.length > 3000 || payload.rooms.length > 500) return "حجم البيانات أكبر من المسموح.";
  for (const session of payload.sessions) {
    if (!session.id || ids.has(session.id)) return "يوجد رقم موعد مفقود أو مكرر.";
    ids.add(session.id);
    const roomExists = payload.rooms.some((room: any) => room.id === session.roomId);
    const departmentExists = payload.departments.some((department: any) => department.id === session.departmentId);
    const group = payload.groups.find((candidate: any) => candidate.id === session.groupId);
    if (!session.title?.trim() || !session.course?.trim() || !roomExists || !departmentExists || !group || group.departmentId !== session.departmentId || !Number.isInteger(session.day) || session.day < 0 || session.day > 6 || ![undefined, 1, 2].includes(session.week) || !Number.isInteger(session.start) || !Number.isInteger(session.end) || String(session.title).length > 200 || String(session.course).length > 200 || String(session.instructor ?? "").length > 200 || session.start < window.start || session.end > window.end || session.end <= session.start || !["محاضرة", "سكشن", "معمل"].includes(session.type)) return "تحقق من المادة والقسم والمجموعة والقاعة والوقت.";
  }
  return null;
}

async function handler(request: Request): Promise<Response> {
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
    return reply({ ok, storage: ok ? "supabase" : "unavailable" }, ok ? 200 : 503);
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
    const { error: privateError } = await admin.from("campus_student_private").insert({ user_id: userId, national_id_enc: await encryptId(nationalId), national_id_hash: idHash, student_code: studentCode });
    if (privateError) { await rollback(); return reply({ error: genericError }, 409); }
    const origin = request.headers.get("origin");
    const redirectTo = `${origin && portalOrigins.includes(origin) ? origin : portalOrigins[0]}/`;
    const { error: mailError } = await mailer.auth.resend({ type: "signup", email, options: { emailRedirectTo: redirectTo } });
    return reply({ created: true, confirmationSent: !mailError }, 201);
  }

  const auth = await authenticatedUser(request);
  if (!("authUser" in auth)) return reply({ error: auth.error }, auth.status);
  const { authUser, profile } = auth;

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
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه الصفحة لمسؤول النظام فقط." }, 403);
    const [{ data: profiles, error: profilesError }, { data: userList, error: usersError }] = await Promise.all([
      admin.from("campus_profiles").select("id,email,display_name,campus_role,department_id,group_id,active,created_at").order("created_at", { ascending: false }),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);
    if (profilesError || usersError) return reply({ error: "تعذر تحميل الحسابات." }, 500);
    const users = new Map(userList.users.map((item) => [item.id, item]));
    return reply((profiles ?? []).map((item) => ({ id: item.id, name: item.display_name, email: item.email, campusRole: item.campus_role, departmentId: item.department_id, groupId: item.group_id, active: item.active, createdAt: item.created_at, emailConfirmed: !!users.get(item.id)?.email_confirmed_at })));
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

  if (action === "students-list") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه الصفحة لمسؤول النظام فقط." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير متاحة." }, 503);
    const [{ data: students, error: studentsError }, { data: privates }, { data: registry }] = await Promise.all([
      admin.from("campus_profiles").select("id,email,display_name,department_id,group_id,active,created_at").eq("campus_role", "student").order("created_at", { ascending: false }),
      admin.from("campus_student_private").select("user_id,national_id_enc,student_code"),
      admin.from("campus_student_registry").select("claimed_by,student_code"),
    ]);
    if (studentsError) return reply({ error: "تعذر تحميل الطلاب." }, 500);
    const priv = new Map((privates ?? []).map((row: any) => [row.user_id, row]));
    const codes = new Map((registry ?? []).filter((row: any) => row.claimed_by).map((row: any) => [row.claimed_by, row.student_code]));
    const full = body.full === true;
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
      return { id: row.id, name: row.display_name, email: row.email, nationalId: full ? (decrypted.get(row.id) ?? "") : undefined, hasNationalId: Boolean(priv.get(row.id)), studentCode: priv.get(row.id)?.student_code ?? codes.get(row.id) ?? "", departmentId: row.department_id, department: department?.name ?? row.department_id, groupId: row.group_id, year: group?.year ?? null, section: group?.section ?? null, bigGroup: group?.bigGroup ?? null, active: row.active !== false, registeredAt: row.created_at };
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
        const hay = `${row.name} ${row.email} ${row.studentCode} ${row.department} ${row.section ?? ""} ${row.year ?? ""}`.toLowerCase();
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
    const allowed: Role[] = ["system_admin", "department_head", "schedule_coordinator", "student"];
    if (typeof name !== "string" || !name.trim() || typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || name.length > 120 || typeof password !== "string" || password.length < 12 || !allowed.includes(campusRole)) return reply({ error: "أدخل الاسم والبريد وكلمة مرور من ١٢ حرفًا واختر دورًا صحيحًا." }, 400);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير متاحة." }, 503);
    if (["department_head", "schedule_coordinator"].includes(campusRole) && !current.schedule.departments.some((department) => department.id === departmentId)) return reply({ error: "اختر قسمًا صحيحًا لهذا الدور." }, 400);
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
    const { error: profileError } = await admin.from("campus_profiles").insert({ id: created.user.id, email: normalizedEmail, display_name: name.trim(), campus_role: campusRole, department_id: departmentId ?? null, group_id: groupId ?? null, active: true });
    if (profileError) {
      await admin.auth.admin.deleteUser(created.user.id);
      return reply({ error: profileError.code === "23505" ? "هذا الدور مسجل بالفعل لهذا القسم." : "تعذر حفظ صلاحية الحساب." }, 409);
    }
    await audit(authUser.id, "account-create", `${normalizedEmail}:${campusRole}`);
    return reply({ created: true, user: { id: created.user.id, name: name.trim(), email: normalizedEmail, campusRole, departmentId: departmentId ?? null, groupId: groupId ?? null } }, 201);
  }

  if (action === "account-update") {
    if (!hasRole(profile, "system_admin")) return reply({ error: "هذه العملية لمسؤول النظام فقط." }, 403);
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return reply({ error: "طلب غير مكتمل." }, 400);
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
    if (!hasRole(profile, "system_admin", "schedule_coordinator")) return reply({ error: "ليس لديك صلاحية تعديل الجداول." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const invalid = validateSchedule(body);
    if (invalid) return reply({ error: invalid }, 400);
    let next: Schedule;
    if (profile.campus_role === "schedule_coordinator") {
      const dept = profile.department_id;
      if (!dept) return reply({ error: "حسابك غير مرتبط بقسم." }, 403);
      // Coordinators may only change sessions of their own department; rooms, groups and maintenance come from the server.
      const theirs = current.schedule.sessions.filter((item) => item.departmentId !== dept);
      const attemptedOthers = body.sessions.filter((item: any) => item.departmentId !== dept);
      if (JSON.stringify(theirs) !== JSON.stringify(attemptedOthers)) return reply({ error: "يمكنك تعديل جدول قسمك فقط." }, 403);
      // Untouched sessions keep their status. Only new or edited ones go back to draft.
      const oldById = new Map(current.schedule.sessions.map((item: any) => [item.id, item]));
      const strip = (item: any) => JSON.stringify({ ...item, status: undefined, submittedBy: undefined, approvedBy: undefined, note: undefined });
      let changed = false;
      const mine = body.sessions.filter((item: any) => item.departmentId === dept).map((item: any) => {
        const old: any = oldById.get(item.id);
        if (old && old.departmentId === dept && strip(old) === strip(item)) return old;
        changed = true;
        return { ...item, status: "draft", submittedBy: undefined, approvedBy: undefined };
      });
      if (current.schedule.sessions.filter((item: any) => item.departmentId === dept).length !== mine.length) changed = true;
      const combined = [...theirs, ...mine];
      const serverView = { ...current.schedule, sessions: combined };
      const invalidMine = validateSchedule(serverView);
      if (invalidMine) return reply({ error: invalidMine }, 400);
      const issue = mine.flatMap((session: any) => findIssues(session, combined, current.schedule.rooms).map((message: string) => ({ session: session.title, message })))[0];
      if (issue) return reply({ error: "لا يمكن حفظ موعد يتعارض مع حجز أو صيانة.", conflicts: [issue] }, 409);
      next = { ...current.schedule, sessions: combined, published: changed ? false : current.schedule.published } as Schedule;
    } else {
      const issue = body.sessions.flatMap((session: any) => findIssues(session, body.sessions.filter((other: any) => other.id !== session.id), body.rooms).map((message: string) => ({ session: session.title, message })))[0];
      if (issue) return reply({ error: "أصلح تعارضات الجدول قبل الحفظ.", conflicts: [issue] }, 409);
      const invalidPublish = body.sessions.some((session: any) => session.status === "published" && !["approved", "published"].includes(current.schedule.sessions.find((old) => old.id === session.id)?.status ?? ""));
      if (invalidPublish) return reply({ error: "يجب اعتماد الجدول من رئيس القسم قبل نشره." }, 409);
      next = { ...body, weekAnchor: (current.schedule as any).weekAnchor, published: false } as Schedule;
    }
    // Repeated classes are reported back to the coordinator, never blocked
    // (owner decision, remediation brief section 6 rule 4).
    const warnings = [...new Set(next.sessions.flatMap((session: any) => findWarnings(session, next.sessions.filter((other: any) => other.id !== session.id)).map((item) => item.message)))];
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
        { action: "schedule-save", target: `النسخة ${current.version}: +${added.length} / -${removed.length} / ~${edited.length} من ${next.sessions.length} موعدًا` },
      ];
      auditLogged = await auditMany(authUser.id, rows);
    } catch (cause) {
      console.error("campus-api: change log failed", cause instanceof Error ? cause.message : String(cause));
      auditLogged = false;
    }
    return reply({ saved: true, storage: "supabase", ...(warnings.length ? { warnings } : {}), ...(auditLogged ? {} : { warning: "تم حفظ الجدول، لكن سجل التغييرات لم يُكتب بالكامل. أبلغ مسؤول النظام." }) });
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
    const allowed = transition === "submit" ? hasRole(profile, "schedule_coordinator", "system_admin") : hasRole(profile, "department_head", "system_admin");
    if (!allowed) return reply({ error: "هذه الخطوة غير متاحة لصلاحيتك." }, 403);
    if (!Array.isArray(sessionIds) || !sessionIds.length || !["submit", "approve", "publish", "return"].includes(transition)) return reply({ error: "طلب اعتماد غير مكتمل." }, 400);
    if (transition === "publish" && profile.campus_role !== "system_admin") return reply({ error: "النشر النهائي لمسؤول النظام." }, 403);
    if (transition === "submit" && profile.campus_role !== "schedule_coordinator" && profile.campus_role !== "system_admin") return reply({ error: "إرسال الجدول للمراجعة لمسؤول الجدول." }, 403);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    const required = transition === "submit" ? "draft" : transition === "approve" ? "submitted" : transition === "publish" ? "approved" : "submitted";
    const selected = current.schedule.sessions.filter((item) => sessionIds.includes(item.id));
    if (selected.length !== sessionIds.length || selected.some((item) => item.status !== required || (profile.campus_role !== "system_admin" && item.departmentId !== profile.department_id))) return reply({ error: "بعض المواعيد خارج قسمك أو حالتها لا تسمح بهذه الخطوة." }, 409);
    if (transition === "approve" || transition === "publish") {
      const issue = selected.flatMap((session) => findIssues(session, current.schedule.sessions.filter((item) => item.id !== session.id), current.schedule.rooms).map((message) => ({ session: session.title, message })))[0];
      if (issue) return reply({ error: transition === "approve" ? "يوجد تعارض أو صيانة مؤثرة؛ لا يمكن اعتماد الجدول." : "يوجد تعارض قبل النشر.", conflicts: [issue] }, 409);
    }
    const sessions = current.schedule.sessions.map((item) => !sessionIds.includes(item.id) ? item : transition === "submit" ? { ...item, status: "submitted", submittedBy: profile.display_name } : transition === "approve" ? { ...item, status: "approved", approvedBy: profile.display_name } : transition === "return" ? { ...item, status: "draft", note } : { ...item, status: "published" });
    const next = { ...current.schedule, sessions, published: transition === "publish" ? sessions.every((item) => item.status === "published") : current.schedule.published } as Schedule;
    const saved = await saveSchedule(authUser.id, current.version, next, { previous: current.schedule, action: `schedule-${transition}` });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    const transitionLogged = await audit(authUser.id, `schedule-${transition}`, `${selected.length} مواعيد: ${selected.slice(0, 3).map((item) => item.title).join("، ")}${selected.length > 3 ? "…" : ""}`);
    return reply({ saved: true, action: transition, ...(transitionLogged ? {} : { warning: "تم تنفيذ الخطوة، لكن سجل التغييرات لم يُكتب. أبلغ مسؤول النظام." }) });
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
    if (!id || !name || !["A", "G", "D", "F", "C", "Online"].includes(building) || (capacity !== undefined && (!Number.isInteger(capacity) || capacity < 1 || capacity > 2000))) return reply({ error: "أدخل رقم القاعة واسمها ومبنى صحيحًا وسعة منطقية." }, 400);
    const current = await readSchedule();
    if (!current) return reply({ error: "بيانات الجدول غير موجودة." }, 503);
    if (current.schedule.rooms.some((room) => room.id.toUpperCase() === id)) return reply({ error: "رقم القاعة مستخدم بالفعل." }, 409);
    const room = { id, name, building, capacity, state: "available" as const };
    const saved = await saveSchedule(authUser.id, current.version, { ...current.schedule, rooms: [...current.schedule.rooms, room] }, { previous: current.schedule, action: "room-create" });
    if (!saved) return reply({ error: "تغير الجدول في جلسة أخرى. حدّث الصفحة ثم أعد المحاولة." }, 409);
    return reply({ room }, 201);
  }

  return reply({ error: "الإجراء غير معروف." }, 404);
}

// The allow-origin header is decided per request: only the college's own
// origins get one, everything else gets no header and the browser blocks it.
function withCors(request: Request, response: Response) {
  const origin = request.headers.get("origin");
  const headers = new Headers(response.headers);
  headers.delete("access-control-allow-origin");
  if (origin && officialOrigins.has(origin)) headers.set("access-control-allow-origin", origin);
  headers.set("vary", "Origin");
  return new Response(response.body, { status: response.status, headers });
}

Deno.serve(async (request) => {
  let response: Response;
  try { response = await handler(request); }
  catch (error) {
    console.error("campus-api failure", error);
    response = reply({ error: "تعذر إكمال العملية. حاول مرة أخرى أو تواصل مع مسؤول النظام." }, 500);
  }
  return withCors(request, response);
});


