import { describe, expect, it } from "vitest";
import { delegatedDepartments, delegationCovers } from "../supabase/functions/campus-api/delegation";

const row = (over: Partial<{ starts_on: string; ends_on: string; active: boolean; department_id: string }> = {}) => ({
  department_id: "ai", starts_on: "2026-12-01", ends_on: "2026-12-10", active: true, ...over,
});

describe("approval delegation", () => {
  it("covers a day inside the range", () => {
    expect(delegationCovers(row(), "2026-12-05")).toBe(true);
  });
  it("covers the first and last day", () => {
    expect(delegationCovers(row(), "2026-12-01")).toBe(true);
    expect(delegationCovers(row(), "2026-12-10")).toBe(true);
  });
  it("allows nothing before it starts or after it ends", () => {
    expect(delegationCovers(row(), "2026-11-30")).toBe(false);
    expect(delegationCovers(row(), "2026-12-11")).toBe(false);
  });
  it("allows nothing once it is switched off", () => {
    expect(delegationCovers(row({ active: false }), "2026-12-05")).toBe(false);
  });
  it("collects only the departments covered today", () => {
    const rows = [row(), row({ department_id: "ds", starts_on: "2027-01-01", ends_on: "2027-01-05" })];
    expect([...delegatedDepartments(rows, "2026-12-05")]).toEqual(["ai"]);
  });
});
