## 2026-12-05 — سجل المحاضرين والمقررات (بداية المرحلة 3)

- جدولان جديدان: `campus_lecturers` (اسم فريد، قسم، بريد، حالة) و`campus_courses` (كود فريد، اسم، قسم، ساعات معتمدة)، مع RLS للقراءة فقط للمستخدمين المسجلين والكتابة من الـ edge function.
- إجراءات `catalog-list` و`lecturer-save` و`course-save` (مسؤول النظام أو مسؤول الجدول) مع سجل تعديلات لكل عملية، ورفض الاسم أو الكود المكرر برسالة واضحة.
- شاشة `/admin/catalog` لإضافة وتعديل المحاضرين والمقررات، مربوطة من شاشة الأقسام.
- الجدول الحالي لم يُمسّ: أسماء المحاضرين وأكواد المقررات داخل المواعيد تبقى نصًا حرًا حتى تُربط بالكتالوج في خطوة تالية.
- التراجع: `drop table public.campus_courses; drop table public.campus_lecturers;` (لا شيء يشير إليهما بعد).

## 2026-12-05 — تقارير تشغيلية من الجدول

- `lib/reports.ts`: إشغال كل قاعة مقابل ساعات اليوم الدراسي، أحمال المحاضرين، مسار الاعتماد لكل مرحلة، والإجماليات.
- صفحة `/admin/reports` (مسؤول النظام، مسؤول الجدول، رئيس القسم): الإجمالي، مسار الاعتماد، أعلى 10 قاعات إشغالًا، أقل 5 قاعات، وأحمال المحاضرين. كلها محسوبة من الجدول المحفوظ، لا أرقام مُفترضة.
- 4 اختبارات في `tests/reports.test.ts`.

## 2026-12-05 — إدارة الأقسام والمجموعات الدراسية

- شاشة جديدة `/admin/org`: إضافة قسم وتعديل اسمه واختصاره ولونه (مسؤول النظام)، وإضافة مجموعة دراسية (قسم، فرقة، سكشن، مجموعة كبيرة، اسم معروض) وتعديلها.
- إجراءان في الـ edge function: `department-save` (مسؤول النظام) و`group-save` (مسؤول النظام أو مسؤول الجدول)، مع منع تكرار الاختصار ومنع تكرار المجموعة داخل القسم، وسجل تعديلات لكل عملية.
- رابط من صفحة إدارة القاعات إلى الشاشة الجديدة.

## 2026-12-05 — تعديل جماعي للمواعيد

- زر «تعديل جماعي» في لوحة الجدول: نافذة تعرض المواعيد مع تصفية بالقسم وبحث، وتحديد فردي أو «تحديد الكل»، ثم تغيير القاعة أو النوع أو المحاضر لدفعة واحدة.
- `lib/bulk-edit.ts` يطبّق التغيير على المحدد فقط، ويتجاهل المواعيد التي لن يتغير فيها شيء، فلا يُبلَّغ عن تعديل لم يحدث.
- الحفظ يمر عبر مسار الحفظ نفسه: تأكيد واحد للتغييرات التي تمسّ مواعيد منشورة، وفحص تعارضات واحد على الدفعة، وحماية المواعيد المنشورة كما هي.
- 5 اختبارات في `tests/bulk-edit.test.ts`.

## 2026-12-05 — تصدير الجدول إلى Excel وPDF

- `lib/export.ts`: بناء صفوف الجدول مرة واحدة (`scheduleRows`) ثم تصديرها CSV (بـ BOM عربي) أو ملف `.xlsx` حقيقي بدون أي مكتبة خارجية، أو صفحة طباعة RTL بحجم A4 أفقي.
- زرّان جديدان في اللوحة بجانب «تصدير الجدول»: Excel و PDF. زر PDF يفتح صفحة الطباعة ليحفظها المستخدم PDF من المتصفح، ورسالة واضحة إن مُنعت النوافذ المنبثقة.
- الملف الناتج يُفتح في Excel وLibreOffice (تحقق فعلي بتحويله إلى CSV عبر LibreOffice).
- 3 اختبارات في `tests/export.test.ts` (ترتيب الصفوف وتنسيق نصف الساعة، BOM والاقتباس، بنية ملف xlsx).

## 2026-12-05 — تنبيه عند وضع الموعد في مكان غير مناسب

- `lib/room-fit.ts`: تنبيه غير مانع عندما تكون المحاضرة النظرية في مكان مسجّل كمعمل، أو المعمل في قاعة نظرية. لا يظهر أي تنبيه قبل أن تُسجّل الكلية نوع المكان.
- نموذج الموعد يعرض التنبيه أسفل خانات الوقت والقاعة، وقائمة القاعات تُظهر نوع كل مكان بجانب اسمه.
- خمس اختبارات في `tests/room-fit.test.ts`.

## 2026-12-05 — سعة القاعة ونوعها قابلة للتعديل

- إجراء جديد `room-update` في الـ edge function (مسؤول النظام فقط، مع سجل `room-update` في سجل التعديلات): تعديل الاسم والمبنى والسعة والنوع لأي مكان قائم.
- نوع المكان (`kind`: قاعة / معمل / سكشن) مضاف إلى نموذج بيانات الجدول؛ لا يحتاج هجرة لأنه داخل حقل الجدول الحالي.
- صفحة إدارة القاعات تعرض كل مكان مع خانة السعة وقائمة النوع، وتحفظ التغيير مباشرة.
- الغرض: تمكين الكلية من إدخال البيانات التي تعتمد عليها تنبيهات السعة والنوع (كانت الحقول موجودة لكن لا يمكن تعبئتها بعد الإنشاء).

## 2026-12-05 — إشعارات حقيقية لخطوات الاعتماد

- جدول جديد `campus_notifications` (RLS مفعّل: كل مستخدم يقرأ إشعاراته ويعلّمها مقروءة فقط، والإدخال من الـ edge function بمفتاح الخدمة).
- كل خطوة في سلسلة الاعتماد تكتب إشعارًا لمن عليه الدور: الإرسال ← رئيس القسم، مراجعة القسم ← مسؤول الجداول العام ومسؤول النظام، المراجعة العامة ← رئيس القسم، الاعتماد ← مسؤول الجداول ومسؤول النظام، النشر والإعادة ← منشئ الجدول في نفس القسم. لا يُشعر من نفّذ الخطوة نفسه.
- `notify-rules.ts`: قواعد المستلمين والنص في ملف واحد مختبَر (`tests/notify-rules.test.ts`).
- جرس الإشعارات في اللوحة يقرأ من `/api/notifications` ويعرض آخر 6 إشعارات، ويعلّمها مقروءة عند الفتح.
- الإشعارات «أفضل جهد»: فشل كتابتها لا يلغي خطوة اعتماد تم حفظها.
- التراجع: `drop table if exists public.campus_notifications;`

## 2026-12-05 — نصف ساعة كأصغر مدة للموعد (قرار المالك 1)

- `lib/time.ts`: مصدر واحد لتنسيق الوقت (`formatTime`) والتحقق من خطوة نصف الساعة (`isHalfHourStep`) وبناء خيارات النموذج (`timeOptions`).
- `lib/schedule-rules.ts` + `supabase/functions/campus-api/schedule-model.ts`: القبول أصبح مضاعفات 0.5 ساعة، وأي قيمة غير ذلك تُرفض برسالة واضحة. البيانات القديمة (ساعات كاملة) تبقى صحيحة.
- نموذج الموعد في اللوحة يعرض كل أنصاف الساعات داخل نافذة اليوم.
- تصدير ICS يكتب الدقائق فعليًا (`093000`) بدل `090000`.
- شاشات الطالب (التطبيق والبوابة) والإشعارات تعرض الوقت عبر `formatTime`.
- اختبارات جديدة في `tests/time.test.ts` (تنسيق، تحقق، خيارات، ICS).
# Changelog

Newest first. One entry per shipped change, with the commit subject.

## 2026-12-05 — phase 1 fixes

- `grid`: the timetable grid is drawn from the college's session window instead of
  a fixed 9-17 list. Seven live appointments ending at 18:00 were previously
  outside the visible grid. New `lib/grid.ts` holds the geometry and is unit
  tested.
- `published protection`: a save no longer sends a published appointment back to
  draft. `publish-guard.ts` keeps its published status, keeps the approver on the
  record, reports the affected appointments to the caller, and writes a
  `session-published-edit` audit row for each. The board asks for confirmation,
  listing exactly which published appointments the save will change.
- `students export`: CSV and PDF exports of full national IDs now require an
  explicit confirmation that says the file contains personal data and that the
  export is recorded.
- `docs`: architecture, database schema, canonical permission matrix,
  implementation roadmap, changelog and testing report added; `permissions.md`
  reduced to a pointer.
