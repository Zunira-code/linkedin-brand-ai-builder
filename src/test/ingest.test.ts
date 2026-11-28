import { describe, it, expect } from "vitest";
import { autoMap, parseCsv, rowsToCommit, sampleCsv, validate } from "@/lib/ingest";

const branches = [{ id: "b1", name: "Nairobi CBD", code: "NBO" }, { id: "b2", name: "Mombasa", code: null }];

describe("data hub ingest", () => {
  it("sample template maps every standard metric automatically", () => {
    const rows = parseCsv(sampleCsv("monthly_metrics", ["Nairobi CBD", "Mombasa"]));
    const map = autoMap("monthly_metrics", Object.keys(rows[0]!));
    for (const k of ["period", "branch", "revenue", "overhead", "receivables_balance", "orders", "utilization_pct"]) expect(map[k]).toBeTruthy();
    const c = validate("monthly_metrics", rows, map, branches, new Set());
    expect(c.every((r) => r.errors.length === 0)).toBe(true);
  });
  it("uses the default branch when the file has none", () => {
    const rows = [{ date: "2026-09", revenue: "100" }];
    const c = validate("monthly_metrics", rows, { period: "date", revenue: "revenue" }, branches, new Set(), { defaultBranchId: "b2" });
    expect(c[0]!.errors).toEqual([]);
    expect(c[0]!.values["branch_id"]).toBe("b2");
  });
  it("errors on bad numbers and flags negatives and missing values", () => {
    const rows = [{ date: "2026-09", branch: "NBO", revenue: "abc", expenses: "" }, { date: "2026-08", branch: "NBO", revenue: "-5", expenses: "" }];
    const c = validate("monthly_metrics", rows, { period: "date", branch: "branch", revenue: "revenue", overhead: "expenses" }, branches, new Set());
    expect(c[0]!.errors.join()).toContain("not a valid number");
    expect(c[1]!.flags.join()).toContain("Negative Revenue");
    expect(c[1]!.flags.join()).toContain("Missing: Expenses / overhead");
  });
  it("flags existing duplicates and lets users exclude flagged rows", () => {
    const rows = [{ date: "2026-09", branch: "NBO", revenue: "10" }, { date: "2026-08", branch: "NBO", revenue: "10" }];
    const c = validate("monthly_metrics", rows, { period: "date", branch: "branch", revenue: "revenue" }, branches, new Set(["b1|2026-09-01"]));
    expect(c[0]!.flags.join()).toContain("duplicate");
    expect(rowsToCommit(c, new Set([0])).map((r) => r.index)).toEqual([1]);
  });
});
