import { describe, expect, it } from "vitest";
import { aalOf, needsSecondStep } from "../supabase/functions/campus-api/mfa";

// Builds an unsigned token shaped like the ones Supabase issues: only the claim
// matters here, and nothing in this code verifies signatures.
function token(claims: Record<string, unknown>) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "HS256" })}.${encode(claims)}.signature`;
}

describe("aalOf", () => {
  it("reads the level Supabase puts in the token", () => {
    expect(aalOf(token({ aal: "aal2" }))).toBe("aal2");
    expect(aalOf(token({ aal: "aal1" }))).toBe("aal1");
  });
  it("falls back to aal1 for a token it cannot read", () => {
    expect(aalOf("not-a-token")).toBe("aal1");
    expect(aalOf("")).toBe("aal1");
  });
});

describe("needsSecondStep", () => {
  it("lets an administrator who has not enrolled keep working", () => {
    expect(needsSecondStep("system_admin", false, token({ aal: "aal1" }))).toBe(false);
  });
  it("refuses a privileged call once the administrator has enrolled", () => {
    expect(needsSecondStep("system_admin", true, token({ aal: "aal1" }))).toBe(true);
    expect(needsSecondStep("department_head", true, token({ aal: "aal1" }))).toBe(true);
  });
  it("accepts the second step", () => {
    expect(needsSecondStep("system_admin", true, token({ aal: "aal2" }))).toBe(false);
  });
  it("never asks a student for a second step", () => {
    expect(needsSecondStep("student", true, token({ aal: "aal1" }))).toBe(false);
  });
});
