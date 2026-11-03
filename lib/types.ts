export type Department = {
  id: string;
  name: string;
  short: string;
  color: string;
};

export type Room = {
  id: string;
  name: string;
  building: string;
  capacity: number;
  state: "available" | "maintenance";
  note?: string;
};

export type Session = {
  id: string;
  title: string;
  course: string;
  departmentId: string;
  instructor: string;
  roomId: string;
  day: number;
  start: number;
  end: number;
  type: "محاضرة" | "سكشن" | "معمل";
};

export type ScheduleData = {
  departments: Department[];
  rooms: Room[];
  sessions: Session[];
  published: boolean;
  semester: string;
};
