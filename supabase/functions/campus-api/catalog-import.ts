// Builds the lecturer and course catalog from what the schedule already holds.
// Sessions keep their free-text instructor and course fields; this reads those
// values once so the college starts with its own data instead of an empty list.
export type ImportSession = { instructor?: string; course?: string; title?: string; departmentId?: string };

export function extractCatalog(sessions: ImportSession[]) {
  const lecturers = new Map<string, { name: string; departmentId: string | null }>();
  const courses = new Map<string, { code: string; title: string; departmentId: string | null }>();
  for (const session of sessions) {
    const name = (session.instructor ?? "").trim();
    if (name && name !== "غير محدد" && !lecturers.has(name.toLowerCase())) {
      lecturers.set(name.toLowerCase(), { name, departmentId: session.departmentId ?? null });
    }
    const code = (session.course ?? "").trim().toUpperCase();
    const title = (session.title ?? "").trim();
    if (code && title && !courses.has(code)) {
      courses.set(code, { code, title, departmentId: session.departmentId ?? null });
    }
  }
  return { lecturers: [...lecturers.values()], courses: [...courses.values()] };
}
