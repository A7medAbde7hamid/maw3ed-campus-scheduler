// The schedule a brand-new install starts with: empty.
//
// This used to be a demo timetable with placeholder departments, rooms and
// teachers, and any fresh database seeded itself with it. The college asked for
// no fake data anywhere, so a new install now starts with nothing and waits for
// the real timetable. The shapes below are the ones the function reads and writes.
export type Department = { id: string; name: string; short: string; color: string };

export type Room = {
  id: string; name: string; building: string; capacity?: number; kind?: "قاعة" | "معمل" | "سكشن"; state: "available" | "maintenance"; note?: string;
  maintenance?: { id: string; startDate: string; endDate: string; reason: string; recordedBy: string }[];
};

export type StudyGroup = { id: string; departmentId: string; year: 1 | 2 | 3 | 4; section: number; bigGroup?: number; label: string };

export type Session = {
  id: string; title: string; course: string; departmentId: string; instructor: string; roomId: string;
  lecturerId?: string; courseId?: string;
  day: number; week?: 1 | 2; start: number; end: number; type: "محاضرة" | "سكشن" | "معمل"; groupId?: string;
  status?: "draft" | "submitted" | "department_reviewed" | "coordinator_reviewed" | "approved" | "published"; submittedBy?: string; departmentReviewedBy?: string; coordinatorReviewedBy?: string; approvedBy?: string; note?: string;
};

export type Schedule = {
  departments: Department[]; rooms: Room[]; sessions: Session[]; groups: StudyGroup[];
  semester: string; weekAnchor?: string; window?: { start: number; end: number };
};

export const emptySchedule: Schedule = {
  departments: [], rooms: [], sessions: [], groups: [], semester: "",
};
