export type CampusRole = "system_admin" | "department_head" | "schedule_coordinator" | "department_officer" | "schedule_creator" | "student";

export type CampusUser = {
  id: string;
  email: string;
  name: string;
  campusRole: CampusRole;
  departmentId?: string;
  groupId?: string;
  active: boolean;
};

export type CampusSession = { user: CampusUser };
