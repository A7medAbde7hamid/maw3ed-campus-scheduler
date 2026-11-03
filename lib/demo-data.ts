import type { ScheduleData } from "./types";

export const demoData: ScheduleData = {
  semester: "الفصل الدراسي الأول 2026 / 2027",
  published: false,
  departments: [
    { id: "cs", name: "علوم الحاسب", short: "حاسبات", color: "#7563e8" },
    { id: "eng", name: "الهندسة", short: "هندسة", color: "#e48d4a" },
    { id: "biz", name: "إدارة الأعمال", short: "إدارة", color: "#318c83" },
    { id: "sci", name: "العلوم", short: "علوم", color: "#4c86cd" },
    { id: "arts", name: "الآداب", short: "آداب", color: "#cc648a" },
    { id: "law", name: "الحقوق", short: "حقوق", color: "#b49443" },
    { id: "media", name: "الإعلام", short: "إعلام", color: "#548d59" }
  ],
  rooms: [
    { id: "r101", name: "قاعة النيل", building: "المبنى الرئيسي", capacity: 120, state: "available" },
    { id: "r102", name: "قاعة المعرفة", building: "المبنى الرئيسي", capacity: 90, state: "available" },
    { id: "r201", name: "مدرج ٢", building: "مبنى العلوم", capacity: 160, state: "available" },
    { id: "r202", name: "معمل الحاسب ١", building: "مبنى العلوم", capacity: 36, state: "available" },
    { id: "r203", name: "معمل الشبكات", building: "مبنى العلوم", capacity: 28, state: "maintenance", note: "صيانة أجهزة العرض حتى ١٢ نوفمبر" },
    { id: "r301", name: "قاعة ابن الهيثم", building: "مبنى الهندسة", capacity: 80, state: "available" },
    { id: "r302", name: "معمل الدوائر", building: "مبنى الهندسة", capacity: 32, state: "available" },
    { id: "r401", name: "قاعة المستقبل", building: "مبنى الإدارة", capacity: 100, state: "available" },
    { id: "r402", name: "قاعة الندوات", building: "مبنى الإدارة", capacity: 64, state: "available" },
    { id: "r501", name: "قاعة التحرير", building: "مبنى الإعلام", capacity: 54, state: "available" }
  ],
  sessions: [
    { id: "s1", title: "هياكل البيانات", course: "CS 204", departmentId: "cs", instructor: "د. مريم خالد", roomId: "r202", day: 0, start: 9, end: 11, type: "معمل" },
    { id: "s2", title: "قواعد البيانات", course: "CS 312", departmentId: "cs", instructor: "د. أحمد سامي", roomId: "r102", day: 0, start: 10, end: 12, type: "محاضرة" },
    { id: "s3", title: "رياضيات هندسية", course: "EN 201", departmentId: "eng", instructor: "م. خالد عادل", roomId: "r301", day: 0, start: 9, end: 11, type: "سكشن" },
    { id: "s4", title: "مبادئ التسويق", course: "BA 101", departmentId: "biz", instructor: "د. ليلى حسن", roomId: "r401", day: 0, start: 11, end: 13, type: "محاضرة" },
    { id: "s5", title: "كيمياء عضوية", course: "SC 220", departmentId: "sci", roomId: "r201", instructor: "د. سارة عاطف", day: 1, start: 9, end: 11, type: "محاضرة" },
    { id: "s6", title: "تحليل وتصميم نظم", course: "CS 305", departmentId: "cs", roomId: "r102", instructor: "د. نادر يوسف", day: 1, start: 11, end: 13, type: "محاضرة" },
    { id: "s7", title: "إلكترونيات", course: "EN 310", departmentId: "eng", roomId: "r302", instructor: "م. ريم عادل", day: 1, start: 10, end: 12, type: "معمل" },
    { id: "s8", title: "نظريات إعلامية", course: "MD 204", departmentId: "media", roomId: "r501", instructor: "د. حسام نجيب", day: 1, start: 12, end: 14, type: "محاضرة" },
    { id: "s9", title: "إحصاء تطبيقي", course: "BA 230", departmentId: "biz", roomId: "r402", instructor: "د. منى فاروق", day: 2, start: 9, end: 11, type: "سكشن" },
    { id: "s10", title: "القانون المدني", course: "LW 103", departmentId: "law", roomId: "r101", instructor: "د. إبراهيم طه", day: 2, start: 11, end: 13, type: "محاضرة" },
    { id: "s11", title: "أدب مقارن", course: "AR 211", departmentId: "arts", roomId: "r102", instructor: "د. إيمان فؤاد", day: 2, start: 10, end: 12, type: "سكشن" },
    { id: "s12", title: "ذكاء اصطناعي", course: "CS 411", departmentId: "cs", roomId: "r202", instructor: "د. هشام فوزي", day: 3, start: 11, end: 13, type: "معمل" },
    { id: "s13", title: "خواص المواد", course: "EN 302", departmentId: "eng", roomId: "r201", instructor: "م. هالة محمود", day: 3, start: 9, end: 11, type: "محاضرة" },
    { id: "s14", title: "صحافة رقمية", course: "MD 220", departmentId: "media", roomId: "r501", instructor: "د. عمرو رأفت", day: 3, start: 13, end: 15, type: "سكشن" },
    { id: "s15", title: "إدارة المشروعات", course: "BA 315", departmentId: "biz", roomId: "r401", instructor: "د. منال عزيز", day: 4, start: 9, end: 11, type: "محاضرة" },
    { id: "s16", title: "معمل قواعد البيانات", course: "CS 312", departmentId: "cs", roomId: "r202", instructor: "م. منار محمد", day: 4, start: 11, end: 13, type: "معمل" },
    { id: "s17", title: "كيمياء تحليلية", course: "SC 214", departmentId: "sci", roomId: "r201", instructor: "د. سارة عاطف", day: 4, start: 12, end: 14, type: "معمل" }
  ]
};
