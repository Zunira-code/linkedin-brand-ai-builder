import { describe, it, expect } from "vitest";
import { applyTemplate, autoMap, parseCsv, rowsToCommit, sampleCsv, validate } from "@/lib/ingest";
import { customByBranch, customFieldErrors, customMetricDefs, mergeCustomMetrics } from "@/lib/custom-metrics";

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
  it("stores custom mapped columns as labelled values and rejects bad numbers", () => {
    const rows = [{ date: "2026-09", branch: "NBO", revenue: "10", "Loan Bk": "1,200,000", NPS: "62%" }, { date: "2026-08", branch: "NBO", revenue: "10", "Loan Bk": "n/a", NPS: "" }];
    const customFields = [{ column: "Loan Bk", label: "Loan book", unit: "currency" as const }, { column: "NPS", label: "Net promoter score", unit: "percent" as const }];
    const c = validate("monthly_metrics", rows, { period: "date", branch: "branch", revenue: "revenue" }, branches, new Set(), { customFields });
    expect(c[0]!.errors).toEqual([]);
    expect(c[0]!.values["custom_metrics"]).toEqual({ loan_book: { label: "Loan book", unit: "currency", value: 1200000 }, net_promoter_score: { label: "Net promoter score", unit: "percent", value: 62 } });
    expect(c[1]!.errors.join()).toContain('Loan book "n/a" is not a valid number');
    expect(c[1]!.flags.join()).toContain("Net promoter score");
  });
  it("blocks custom mappings with a reused column, a blank label or a repeated label", () => {
    const headers = ["date", "revenue", "NPS", "Churn"];
    expect(customFieldErrors([{ column: "NPS", label: "NPS", unit: "number" }], headers, ["date", "revenue"])).toEqual([]);
    expect(customFieldErrors([{ column: "revenue", label: "Rev", unit: "currency" }], headers, ["date", "revenue"]).join()).toContain("mapped more than once");
    expect(customFieldErrors([{ column: "NPS", label: " ", unit: "number" }], headers, []).join()).toContain("Enter a metric label");
    expect(customFieldErrors([{ column: "NPS", label: "Score", unit: "number" }, { column: "Churn", label: "score", unit: "percent" }], headers, []).join()).toContain("used more than once");
  });
  it("auto-maps a new upload from the organization's saved mapping", () => {
    const tpl = { column_map: { period: "Mth", revenue: "Takings", overhead: "Gone" }, custom_fields: [{ column: "Loan Bk", label: "Loan book", unit: "currency" as const }, { column: "Old col", label: "Old", unit: "number" as const }] };
    const a = applyTemplate("monthly_metrics", ["Mth", "Branch", "Takings", "Loan Bk"], tpl);
    expect(a.map).toEqual({ period: "Mth", branch: "Branch", revenue: "Takings" });
    expect(a.custom).toEqual([{ column: "Loan Bk", label: "Loan book", unit: "currency" }]);
    expect(applyTemplate("monthly_metrics", ["month", "revenue"], null).custom).toEqual([]);
  });
  it("keeps earlier custom KPIs when a later file adds others, and lists them per branch", () => {
    const a = { loan_book: { label: "Loan book", unit: "currency" as const, value: 5 } };
    const merged = mergeCustomMetrics(a, { nps: { label: "NPS", unit: "number" as const, value: 62 } });
    expect(Object.keys(merged).sort()).toEqual(["loan_book", "nps"]);
    const rows = [{ branch_id: "b1", period: "2026-08-01", custom_metrics: a }, { branch_id: "b1", period: "2026-09-01", custom_metrics: merged }];
    expect(customMetricDefs(rows).map((d) => d.label)).toEqual(["Loan book", "NPS"]);
    expect(customByBranch(rows, "2026-09-01")["b1"]?.["nps"]?.value).toBe(62);
  });
});
