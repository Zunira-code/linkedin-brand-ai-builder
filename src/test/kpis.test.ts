import { describe, it, expect } from "vitest";
import { branchStatus, pctDelta, varianceCallouts, type MetricRow } from "@/lib/kpis";

const row = (o: Partial<MetricRow>): MetricRow => ({ branch_id: "a", period: "2026-06-01", revenue: 100, revenue_target: 100, gross_margin_pct: 50, overhead: 10, cash_balance: 100, headcount: 1, utilization_pct: 80, orders: 1, ...o });

describe("kpi rules", () => {
  it("period delta", () => {
    expect(pctDelta(110, 100)).toBeCloseTo(10);
    expect(pctDelta(5, 0)).toBeNull();
  });
  it("branch status", () => {
    expect(branchStatus({ vsTargetPct: 0, overdueRatio: 0.1, utilization: 80, costRatio: 0.2 })).toBe("healthy");
    expect(branchStatus({ vsTargetPct: -12, overdueRatio: 0.1, utilization: 80, costRatio: 0.2 })).toBe("warning");
    expect(branchStatus({ vsTargetPct: 0, overdueRatio: 0.8, utilization: 80, costRatio: 0.2 })).toBe("critical");
  });
  it("flags branch over cost threshold", () => {
    const c = varianceCallouts([row({ overhead: 40 })], () => "HQ", {});
    expect(c.some((x) => x.category === "financial" && x.text.includes("cost threshold"))).toBe(true);
  });
  it("flags high overdue as receivables", () => {
    const c = varianceCallouts([row({})], () => "HQ", { a: 120 });
    expect(c.find((x) => x.category === "receivables")?.level).toBe("high");
  });
});
