import { describe, expect, it } from "vitest";
import { maskNationalId } from "../lib/mask";

describe("maskNationalId", () => {
  it("shows the last four digits behind dots", () => {
    expect(maskNationalId("1234")).toBe("••••••1234");
  });

  it("falls back to a full mask when nothing is stored", () => {
    expect(maskNationalId(null)).toBe("••••••••••");
    expect(maskNationalId(undefined)).toBe("••••••••••");
    expect(maskNationalId("")).toBe("••••••••••");
  });

  it("never renders more or fewer than four digits", () => {
    expect(maskNationalId("12")).toBe("••••••••••");
    expect(maskNationalId("12345")).toBe("••••••••••");
  });
});
