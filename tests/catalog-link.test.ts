import { describe, expect, it } from "vitest";
import { catalogLinkIssue } from "../supabase/functions/campus-api/catalog-link";

const catalog = { lecturers: new Set(["lec-1"]), courses: new Set(["crs-1"]) };

describe("catalog link", () => {
  it("accepts a session with no link", () => {
    expect(catalogLinkIssue({}, catalog)).toBeNull();
  });
  it("accepts ids that exist in the catalog", () => {
    expect(catalogLinkIssue({ lecturerId: "lec-1", courseId: "crs-1" }, catalog)).toBeNull();
  });
  it("rejects a lecturer id that is gone", () => {
    expect(catalogLinkIssue({ lecturerId: "lec-2" }, catalog)).toContain("المحاضر");
  });
  it("rejects a course id that is gone", () => {
    expect(catalogLinkIssue({ courseId: "crs-9" }, catalog)).toContain("المقرر");
  });
});
