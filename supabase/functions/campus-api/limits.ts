// Rate limiting, the audit log and schedule history: the bookkeeping every
// action shares. None of it may break the action it records.
import { admin, reply } from "./config.ts";

async function cleanupRateLimit() {
  const marker = "__cleanup";
  const recent = new Date(Date.now() - 600000).toISOString();
  const { data } = await admin.from("campus_rate_limit").select("id").eq("bucket", marker).gte("created_at", recent).limit(1);
  if (data?.length) return;
  await admin.from("campus_rate_limit").insert({ bucket: marker });
  await admin.from("campus_rate_limit").delete().lt("created_at", new Date(Date.now() - 86400000).toISOString());
}

export async function rateLimited(bucket: string, max: number, windowSeconds: number) {
  const since = new Date(Date.now() - windowSeconds * 1000).toISOString();
  const { count, error } = await admin.from("campus_rate_limit").select("id", { count: "exact", head: true }).eq("bucket", bucket).gte("created_at", since);
  if (error) return false;
  if ((count ?? 0) >= max) return true;
  await admin.from("campus_rate_limit").insert({ bucket });
  await cleanupRateLimit();
  return false;
}
export async function recentCount(bucket: string, windowSeconds: number) {
  const { count } = await admin.from("campus_rate_limit").select("id", { count: "exact", head: true }).eq("bucket", bucket).gte("created_at", new Date(Date.now() - windowSeconds * 1000).toISOString());
  return count ?? 0;
}
// Audit writes never block the operation they describe, but a failed write is
// no longer swallowed: it is logged, and the callers that matter report it back
// to the caller as a warning instead of pretending everything was recorded.
export async function audit(actor: string | null, action: string, target?: string) {
  const { error } = await admin.from("campus_audit_log").insert({ actor, action, target: target ?? null });
  if (error) console.error("campus-api: audit insert failed", action, error.message);
  return !error;
}

// One row per change, inserted in batches instead of one round trip per row, and
// without the old 20-row cap that silently dropped the rest of a bulk import.
export async function auditMany(actor: string | null, rows: { action: string; target: string }[]) {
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

export async function recordHistory(entry: { version: number; newVersion: number; snapshot: unknown; actor: string | null; action: string }) {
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
export const cairoToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
export const tooMany = () => reply({ error: "محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى." }, 429);
