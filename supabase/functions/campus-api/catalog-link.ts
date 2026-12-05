// A session can point at a lecturer or course record instead of only carrying
// free text. The link is optional: a session without ids behaves exactly as it
// did before, so old schedules and the import path keep working.
export type CatalogLink = { lecturerId?: string; courseId?: string };
export type CatalogIds = { lecturers: Set<string>; courses: Set<string> };

export function catalogLinkIssue(session: CatalogLink, catalog: CatalogIds): string | null {
  if (session.lecturerId && !catalog.lecturers.has(session.lecturerId)) return "المحاضر المختار لم يعد موجودًا في سجل المحاضرين. اختر محاضرًا آخر أو اترك الحقل فارغًا.";
  if (session.courseId && !catalog.courses.has(session.courseId)) return "المقرر المختار لم يعد موجودًا في سجل المقررات. اختر مقررًا آخر أو اترك الحقل فارغًا.";
  return null;
}
