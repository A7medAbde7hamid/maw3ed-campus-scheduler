import type { ScheduleData } from "./types";

const departments = [
  { id: "ai", name: "الذكاء الاصطناعي AI", short: "AI", color: "#7563e8" },
  { id: "cybersecurity", name: "الأمن السيبراني Cybersecurity", short: "CY", color: "#318c83" },
  { id: "data-science", name: "علوم البيانات Data Science", short: "DS", color: "#4c86cd" },
  { id: "mechatronics", name: "الميكاترونكس Mechatronics", short: "ME", color: "#e48d4a" },
  { id: "autotronics", name: "الأوتوترونكس Autotronics", short: "AT", color: "#cc648a" },
  { id: "industrial-control", name: "التحكم في العمليات الصناعية", short: "IC", color: "#b49443" },
  { id: "garment", name: "صناعة الملابس الجاهزة", short: "ملابس", color: "#548d59" },
];
const roomNames = {
  A: ["A01", "A02", "A03", "A04", "A05", "A301", "A302", "A303", "A304", "A305", "A306", "A-New"],
  G: ["G101", "G102", "G103", "G104", "G105", "G106", "G107", "G201", "G202", "G203", "G204", "G205", "G206", "G207"],
  D: ["D101", "D102", "D103", "D104", "D105", "D106", "D107"],
  F: ["F-SEMNAR"], C: ["C-ROOM-01"],
};

export const demoData: ScheduleData = {
  semester: "الفصل الدراسي الأول 2026 / 2027", published: false, departments,
  rooms: Object.entries(roomNames).flatMap(([building, names]) => names.map((name) => ({
    id: name, name, building, state: "available" as const,
    ...(name === "C-ROOM-01" ? { note: "اسم القاعة وسعتها يحتاجان تأكيدًا من مسؤول النظام" } : {}),
  }))),
  groups: departments.flatMap((department) => [1, 2, 3, 4].flatMap((year) => {
    if (department.id === "ai" && year === 2) return Array.from({ length: 15 }, (_, index) => ({
      id: `ai-y2-g${index + 1}`, departmentId: department.id, year: 2 as const,
      section: index + 1, label: `الفرقة الثانية · المجموعة ${index + 1}`,
    }));
    return [{
      id: `${department.id}-y${year}`, departmentId: department.id, year: year as 1 | 2 | 3 | 4,
      section: 1, label: `الفرقة ${year}`,
    }];
  })),
  sessions: [],
};
