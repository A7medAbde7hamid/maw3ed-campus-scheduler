import { describe, expect, it } from "vitest";
import { gridHours, offsetInWindow, heightOf } from "../lib/grid";
import { applyPublishedProtection } from "../supabase/functions/campus-api/publish-guard";

describe("gridHours", () => {
  it("draws the configured window, not a fixed 9-17 list", () => {
    expect(gridHours({ start: 8, end: 22 })[0]).toBe(8);
    expect(gridHours({ start: 8, end: 22 }).at(-1)).toBe(21);
    expect(gridHours({ start: 8, end: 22 })).toHaveLength(14);
  });

  it("follows a narrower window", () => {
    expect(gridHours({ start: 9, end: 12 })).toEqual([9, 10, 11]);
  });

  it("falls back to the default window when the value is unusable", () => {
    expect(gridHours({ start: 12, end: 8 })[0]).toBe(8);
    expect(gridHours(null)[0]).toBe(8);
  });
});

describe("positions", () => {
  it("places a session relative to the window start", () => {
    expect(offsetInWindow(8, { start: 8, end: 22 })).toBe(0);
    expect(offsetInWindow(9, { start: 8, end: 22 })).toBe(70);
    expect(heightOf(9, 11)).toBe(140);
  });
});

describe("applyPublishedProtection", () => {
  type S = { id: string; title: string; status?: string; start: number; approvedBy?: string };
  const published: S = { id: "s1", title: "Databases", status: "published", approvedBy: "Head", start: 9 };

  it("keeps a published session published when its time changes", () => {
    const result = applyPublishedProtection<S>([published], [{ ...published, start: 10, status: "draft" }]);
    expect(result.sessions[0].status).toBe("published");
    expect(result.sessions[0].approvedBy).toBe("Head");
    expect(result.publishedEdits).toEqual([{ id: "s1", title: "Databases" }]);
  });

  it("does not report an untouched published session", () => {
    const result = applyPublishedProtection<S>([published], [{ ...published, status: "draft" }]);
    expect(result.sessions[0].status).toBe("published");
    expect(result.publishedEdits).toHaveLength(0);
  });

  it("leaves drafts and new sessions alone", () => {
    const draft: S = { id: "s2", title: "Lab", status: "draft", start: 9 };
    const fresh: S = { id: "s3", title: "New", start: 11 };
    const result = applyPublishedProtection<S>([draft], [{ ...draft, start: 10, status: "draft" }, fresh]);
    expect(result.sessions.map((item) => item.status ?? null)).toEqual(["draft", null]);
    expect(result.publishedEdits).toHaveLength(0);
  });
});
