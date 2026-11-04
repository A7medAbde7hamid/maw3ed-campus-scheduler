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
  sessions: [
    { id: "s1", title: "مقدمة في الذكاء الاصطناعي", course: "AI 101", departmentId: "ai", instructor: "د. مريم خالد", roomId: "A301", day: 0, start: 9, end: 11, type: "محاضرة", groupId: "ai-y1", status: "published" },
    { id: "s2", title: "مبادئ الأمن السيبراني", course: "CY 104", departmentId: "cybersecurity", instructor: "م. أحمد سامي", roomId: "G101", day: 0, start: 9, end: 11, type: "سكشن", groupId: "cybersecurity-y1", status: "published" },
    { id: "s3", title: "تحليل البيانات", course: "DS 201", departmentId: "data-science", instructor: "د. سارة عاطف", roomId: "D101", day: 1, start: 10, end: 12, type: "محاضرة", groupId: "data-science-y2", status: "published" },
    { id: "s4", title: "أنظمة الميكاترونكس", course: "ME 203", departmentId: "mechatronics", instructor: "م. خالد عادل", roomId: "F-SEMNAR", day: 2, start: 9, end: 11, type: "محاضرة", groupId: "mechatronics-y2", status: "draft" },
    { id: "s5", title: "أنظمة الأوتوترونكس", course: "AT 210", departmentId: "autotronics", instructor: "م. ريم عادل", roomId: "A302", day: 3, start: 11, end: 13, type: "معمل", groupId: "autotronics-y2", status: "draft" },
    { id: "s6", title: "التحكم في العمليات", course: "IC 301", departmentId: "industrial-control", instructor: "د. هالة محمود", roomId: "G201", day: 4, start: 9, end: 11, type: "سكشن", groupId: "industrial-control-y3", status: "draft" },
    { id: "s7", title: "تقنيات صناعة الملابس", course: "GM 101", departmentId: "garment", instructor: "د. منى فاروق", roomId: "C-ROOM-01", day: 1, start: 12, end: 14, type: "محاضرة", groupId: "garment-y1", status: "published" },
  ],
};
