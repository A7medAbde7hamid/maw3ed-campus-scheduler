export type Department = { id: string; name: string; short: string; color: string };
export type Room = {
  id: string; name: string; building: string; capacity?: number; kind?: "قاعة" | "معمل" | "سكشن"; state: "available" | "maintenance"; note?: string;
  maintenance?: { id: string; startDate: string; endDate: string; reason: string; recordedBy: string }[];
};
export type StudyGroup = { id: string; departmentId: string; year: 1 | 2 | 3 | 4; section: number; bigGroup?: number; label: string };
export type Session = {
  id: string; title: string; course: string; departmentId: string; instructor: string; roomId: string;
  // Optional links to the lecturer and course records; free text stays authoritative for display.
  lecturerId?: string; courseId?: string;
  day: number; week?: 1 | 2; start: number; end: number; type: "محاضرة" | "سكشن" | "معمل"; groupId?: string;
  status?: "draft" | "submitted" | "department_reviewed" | "coordinator_reviewed" | "approved" | "published"; submittedBy?: string; departmentReviewedBy?: string; coordinatorReviewedBy?: string; approvedBy?: string; note?: string;
  // Set while a session runs online because its room is closed. roomId then points at the Online room.
  online?: { fromRoomId: string; since: string };
};
export type ScheduleData = {
  departments: Department[]; rooms: Room[]; sessions: Session[]; groups: StudyGroup[]; semester: string; weekAnchor?: string;
  // The college working window for sessions, set by the system admin (default 08:00-22:00).
  window?: { start: number; end: number };
};
