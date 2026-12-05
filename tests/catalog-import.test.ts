import { describe, expect, it } from "vitest";
import { extractCatalog } from "../supabase/functions/campus-api/catalog-import";

describe("catalog import", () => {
  it("takes each lecturer once, case-insensitively", () => {
    const { lecturers } = extractCatalog([
      { instructor: "منى عبد الرحمن", course: "CS 204", title: "قواعد البيانات", departmentId: "ai" },
      { instructor: "منى عبد الرحمن", course: "CS 205", title: "الشبكات", departmentId: "ai" },
      { instructor: "كريم فؤاد", course: "CS 204", title: "قواعد البيانات", departmentId: "cs" },
    ]);
    expect(lecturers).toEqual([
      { name: "منى عبد الرحمن", departmentId: "ai" },
      { name: "كريم فؤاد", departmentId: "cs" },
    ]);
  });

  it("takes each course once by code and ignores blanks", () => {
    const { courses } = extractCatalog([
      { course: "cs 204", title: "قواعد البيانات", departmentId: "ai" },
      { course: "CS 204", title: "قواعد البيانات", departmentId: "ai" },
      { course: "", title: "بلا كود" },
      { course: "CS 210", title: "" },
    ]);
    expect(courses).toEqual([{ code: "CS 204", title: "قواعد البيانات", departmentId: "ai" }]);
  });

  it("skips the placeholder instructor", () => {
    expect(extractCatalog([{ instructor: "غير محدد", course: "CS 1", title: "م" }]).lecturers).toEqual([]);
  });
});
