import fs from "node:fs/promises";
import path from "node:path";
import { Presentation, PresentationFile } from "file:///C:/Users/a7med/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs";

const root = process.cwd();
const outputDir = path.join(root, "presentation");
const buildDir = path.join(root, ".presentation-build");
await fs.mkdir(outputDir, { recursive: true });
await fs.mkdir(buildDir, { recursive: true });

const deck = Presentation.create({ slideSize: { width: 1280, height: 720 } });
const C = { ink: "#202D2A", muted: "#6B7772", soft: "#F5F4EF", white: "#FFFFFF", green: "#315F57", mint: "#A9D3C0", orange: "#D58C4E", line: "#D9DED9" };
const fontFamily = "Aptos";

function text(slide, content, x, y, w, h, options = {}) {
  const box = slide.shapes.add({
    geometry: "textbox",
    position: { left: x, top: y, width: w, height: h },
    fill: "none",
    line: { style: "solid", fill: "none", width: 0 },
  });
  box.text = content;
  box.text.style = {
    fontFamily,
    fontSize: options.size ?? 24,
    color: options.color ?? C.ink,
    bold: options.bold ?? false,
    alignment: options.align ?? "right",
  };
  return box;
}

function baseSlide(bg = C.soft) {
  const slide = deck.slides.add();
  slide.background.fill = bg;
  return slide;
}

function footer(slide, page, light = false) {
  text(slide, "مَوعد  |  مشروع تنسيق الجداول الجامعية", 70, 674, 620, 22, { size: 13, color: light ? "#C3D5CE" : "#83908A" });
  text(slide, String(page).padStart(2, "0"), 1155, 674, 55, 22, { size: 13, color: light ? "#C3D5CE" : "#83908A", align: "left" });
}

function rule(slide, x, y, width, color = C.line) {
  slide.shapes.add({ geometry: "line", position: { left: x, top: y, width, height: 0 }, line: { style: "solid", fill: color, width: 1 } });
}

// Cover
{
  const s = baseSlide(C.green);
  text(s, "مَوعد", 74, 54, 280, 50, { size: 30, bold: true, color: C.white });
  text(s, "MAW3ED  /  SMART CAMPUS SCHEDULER", 74, 106, 670, 24, { size: 13, bold: true, color: C.mint, align: "left" });
  text(s, "الجداول الجامعية\nبلا تضارب قاعات", 74, 215, 825, 215, { size: 70, bold: true, color: C.white });
  text(s, "منصة موحدة تمنع تعارض الأماكن بين سبعة أقسام،\nوتوضح القاعات المغلقة للصيانة قبل نشر الجدول.", 78, 455, 720, 88, { size: 26, color: "#DAE7E1" });
  rule(s, 78, 590, 1125, "#54766E");
  text(s, "مشروع تطبيقي لحل مشكلة يومية في تنسيق الجداول", 78, 610, 760, 32, { size: 17, color: "#C3D5CE" });
  footer(s, 1, true);
}

// Problem
{
  const s = baseSlide();
  text(s, "المشكلة", 74, 54, 260, 25, { size: 15, bold: true, color: C.green });
  text(s, "التعارض يظهر بعد أن يبدأ الضرر", 74, 102, 1050, 72, { size: 48, bold: true });
  text(s, "كل قسم يجهز جدوله على حدة، فتُحجز القاعة نفسها لأكثر من محاضرة في الوقت نفسه.", 74, 184, 1070, 45, { size: 23, color: C.muted });
  const rows = [
    ["١", "جداول منفصلة", "كل منسق يعمل على نسخة لا تعرض حجوزات بقية الأقسام."],
    ["٢", "اكتشاف متأخر", "يظهر التعارض بعد إعلان الجدول ووصول الطلاب إلى القاعة."],
    ["٣", "إعادة متكررة", "تأجيل أو إلغاء، ثم تعديل ونشر جديد قد يستمر لأسابيع."],
  ];
  rows.forEach(([n, title, body], i) => {
    const y = 290 + i * 105;
    text(s, n, 75, y, 55, 52, { size: 35, bold: true, color: i === 1 ? C.orange : C.green, align: "left" });
    text(s, title, 155, y + 2, 300, 42, { size: 25, bold: true });
    text(s, body, 475, y + 3, 680, 46, { size: 20, color: C.muted });
    if (i < 2) rule(s, 155, y + 72, 1000);
  });
  footer(s, 2);
}

// Solution and workflow
{
  const s = baseSlide(C.white);
  text(s, "الحل", 74, 54, 250, 25, { size: 15, bold: true, color: C.green });
  text(s, "موعد واحد موثوق لكل الأقسام", 74, 102, 1080, 72, { size: 48, bold: true });
  text(s, "يُدخل المنسق الموعد، ويفحص النظام المكان والوقت وحالة الصيانة مباشرة.", 74, 183, 1060, 45, { size: 23, color: C.muted });
  const steps = [
    ["01", "نسخة مشتركة", "جداول الأقسام السبعة تظهر في مساحة موحدة."],
    ["02", "فحص تلقائي", "تداخل الوقت والمكان يمنع إضافة الموعد المتعارض."],
    ["03", "حالة القاعات", "تسجيل الصيانة يغلق المكان أمام أي حجز جديد."],
    ["04", "نشر آمن", "لا يُنشر الجدول حتى تصبح التعارضات صفرًا."],
  ];
  steps.forEach(([n, title, body], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 75 + col * 580, y = 292 + row * 160;
    text(s, n, x, y, 90, 55, { size: 31, bold: true, color: C.green, align: "left" });
    rule(s, x, y + 60, 505, C.line);
    text(s, title, x, y + 76, 485, 43, { size: 26, bold: true });
    text(s, body, x, y + 121, 500, 50, { size: 18, color: C.muted });
  });
  footer(s, 3);
}

// Product overview
{
  const s = baseSlide();
  text(s, "داخل التطبيق", 74, 54, 280, 25, { size: 15, bold: true, color: C.green });
  text(s, "لوحة واحدة للعمل اليومي", 74, 102, 1050, 72, { size: 48, bold: true });
  text(s, "لوحة المنسق، مراجعة رئيس القسم، وإدارة النظام في واجهة عربية واضحة.", 74, 183, 1060, 45, { size: 23, color: C.muted });
  text(s, "سير الموافقة", 75, 275, 325, 45, { size: 25, bold: true, color: C.green });
  text(s, "منسق كل قسم يرفع الجدول، ورئيس القسم يراجعه قبل النشر النهائي.", 75, 324, 440, 78, { size: 19, color: C.muted });
  text(s, "واجهة الطالب", 665, 275, 330, 45, { size: 25, bold: true, color: C.green });
  text(s, "بحث بالمادة أو القاعة وعرض الجداول المنشورة للقسم والفرقة.", 665, 324, 440, 78, { size: 19, color: C.muted });
  rule(s, 75, 425, 1125);
  text(s, "مؤشرات متابعة", 75, 454, 400, 43, { size: 25, bold: true });
  text(s, "إجمالي المحاضرات", 75, 515, 230, 34, { size: 16, color: C.muted });
  text(s, "تعارضات المكان", 390, 515, 230, 34, { size: 16, color: C.muted });
  text(s, "قاعات الصيانة", 705, 515, 230, 34, { size: 16, color: C.muted });
  text(s, "جاهزية النشر", 1015, 515, 180, 34, { size: 16, color: C.muted });
  text(s, "بيانات تجريبية", 75, 553, 260, 39, { size: 20, bold: true });
  text(s, "كشف التعارض", 390, 553, 260, 39, { size: 20, bold: true });
  text(s, "صيانة القاعات", 705, 553, 260, 39, { size: 20, bold: true });
  text(s, "مسودات وموافقة", 1015, 553, 200, 39, { size: 20, bold: true, color: C.green });
  text(s, "تشمل الكلية سبعة أقسام و28 مجموعة دراسية؛ وتُضاف القاعات الناقصة من حساب مسؤول النظام.", 75, 624, 1100, 26, { size: 14, color: C.muted });
  footer(s, 4);
}

// Delivery plan and stack
{
  const s = baseSlide(C.green);
  text(s, "التنفيذ", 74, 54, 250, 25, { size: 15, bold: true, color: C.mint });
  text(s, "آلية واضحة لكل دور\nقبل اعتماد الجدول", 74, 104, 1040, 130, { size: 48, bold: true, color: C.white });
  text(s, "Next.js · TypeScript · Node.js · Supabase", 76, 270, 850, 38, { size: 22, color: C.mint, align: "left" });
  rule(s, 76, 347, 1125, "#54766E");
  text(s, "الصلاحيات", 76, 377, 340, 36, { size: 23, bold: true, color: C.white });
  text(s, "مسؤول نظام يدير الحسابات والقاعات، 7 منسقين\nو7 رؤساء أقسام، والطالب يرى المنشور فقط.", 76, 425, 460, 84, { size: 19, color: "#D5E3DD" });
  text(s, "قبل التشغيل الفعلي", 665, 377, 400, 36, { size: 23, bold: true, color: C.white });
  text(s, "إنشاء حساب المسؤول الأول من صفحة الدخول،\nثم إضافة حسابات الكلية واستكمال أسماء القاعات.", 665, 425, 500, 84, { size: 19, color: "#D5E3DD" });
  text(s, "رابط Vercel محمي بدخول أعضاء فريق المشروع (SSO).", 76, 586, 1040, 34, { size: 19, bold: true, color: C.white });
  footer(s, 5, true);
}

for (const [index, slide] of deck.slides.items.entries()) {
  const png = await deck.export({ slide, format: "png", scale: 1 });
  await fs.writeFile(path.join(buildDir, `slide-${index + 1}.png`), new Uint8Array(await png.arrayBuffer()));
}
const draft = await PresentationFile.exportPptx(deck);
await draft.save(path.join(buildDir, "maw3ed-project-presentation-draft.pptx"));
console.log(`Created ${deck.slides.items.length} slides`);
