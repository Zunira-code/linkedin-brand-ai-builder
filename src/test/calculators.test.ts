import { describe, it, expect } from "vitest";
import { reportingRoi, marginScenario, complianceScore, contrastRatio, bestTextColor, COMPLIANCE_ITEMS } from "@/lib/calculators";

describe("reporting ROI", () => {
  it("computes cost of inaction and payback", () => {
    const r = reportingRoi({ branches: 5, staff: 10, hoursPerWeek: 10, hourlyCost: 1000, errorRate: 10, automationPct: 70, annualPlatformCost: 1_000_000 });
    expect(r.costOfInaction).toBe(5_280_000);
    expect(r.hoursSaved).toBeCloseTo(3744);
    expect(r.paybackMonths).toBeCloseTo(1_000_000 / (3_744_000 / 12));
  });
});
describe("margin scenario", () => {
  it("break-even and runway", () => {
    const r = marginScenario({ monthlyRevenue: 1_000_000, grossMarginPct: 40, fixedOverhead: 500_000, overdueReceivables: 1_000_000, cashOnHand: 2_000_000, overheadChangePct: 0, collectionImprovementPct: 10, newBranch: false, newBranchRevenue: 0, newBranchOverhead: 0 });
    expect(r.base.breakEvenRevenue).toBe(1_250_000);
    expect(r.base.runwayMonths).toBe(20);
    expect(r.cashRecovered).toBe(100_000);
    expect(r.scenario.runwayMonths).toBe(21);
  });
});
describe("compliance score", () => {
  it("all yes is 100 Low risk", () => {
    const a = Object.fromEntries(COMPLIANCE_ITEMS.map((i) => [i.id, "yes" as const]));
    expect(complianceScore(a, 5)).toMatchObject({ score: 100, tier: "Low" });
  });
  it("all no is 0 High risk", () => {
    expect(complianceScore({}, 1)).toMatchObject({ score: 0, tier: "High" });
  });
});
describe("contrast", () => {
  it("black on white is 21", () => expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21));
  it("picks white text on navy", () => expect(bestTextColor("#0B1F4D")).toBe("#FFFFFF"));
});

import { agingBuckets, varianceCallouts } from "@/lib/kpis";
describe("kpis", () => {
  it("buckets receivables by days overdue", () => {
    const today = new Date("2026-06-30");
    const b = agingBuckets([
      { branch_id: "a", amount: 100, due_on: "2026-07-10", paid: false, customer: "x" },
      { branch_id: "a", amount: 200, due_on: "2026-06-15", paid: false, customer: "x" },
      { branch_id: "a", amount: 300, due_on: "2026-03-01", paid: false, customer: "x" },
      { branch_id: "a", amount: 999, due_on: "2026-03-01", paid: true, customer: "x" },
    ], today);
    expect(b).toMatchObject({ current: 100, d30: 200, d90: 300, overdue: 500 });
  });
  it("flags revenue 10%+ below target", () => {
    const c = varianceCallouts([{ branch_id: "a", period: "2026-06-01", revenue: 80, revenue_target: 100, gross_margin_pct: 50, overhead: 10, cash_balance: 100, headcount: 1, utilization_pct: 80, orders: 1 }], () => "HQ", {});
    expect(c[0]?.text).toContain("20% below target");
  });
});

import { parseCsv, autoMap, validate } from "@/lib/ingest";
describe("ingest", () => {
  const branches = [{ id: "b1", name: "Nairobi HQ", code: "NBO" }];
  it("parses quoted CSV and maps columns", () => {
    const rows = parseCsv('Branch,Month,Revenue\n"Nairobi HQ",2026-05,"1,200"\nNBO,2026-05,900\nMars,2026-05,1\n');
    const map = autoMap("monthly_metrics", Object.keys(rows[0]!));
    expect(map).toMatchObject({ branch: "Branch", period: "Month", revenue: "Revenue" });
    const v = validate("monthly_metrics", rows, map, branches, new Set());
    expect(v[0]!.values["revenue"]).toBe(1200);
    expect(v[1]!.errors).toContain("Duplicate of an earlier row in this file");
    expect(v[2]!.errors[0]).toContain("Unknown branch");
  });
});

import { operationalRoi, gapPriority } from "@/lib/calculators";
describe("operational savings ROI", () => {
  const base = { mode: "hours" as const, headcount: 10, hoursPerPersonMonth: 100, hourlyCost: 1000, monthlyVolume: 0, costPerUnit: 0, efficiencyGainPct: 30, setupFee: 300_000, monthlyFee: 100_000 };
  it("computes savings and payback from hours", () => {
    const r = operationalRoi(base);
    expect(r.currentMonthly).toBe(1_000_000);
    expect(r.netMonthlySaving).toBe(200_000);
    expect(r.annualSaving).toBe(2_400_000);
    expect(r.paybackMonths).toBe(1.5);
  });
  it("uses cost per unit mode", () => {
    expect(operationalRoi({ ...base, mode: "unit", monthlyVolume: 5000, costPerUnit: 200 }).currentMonthly).toBe(1_000_000);
  });
  it("never pays back when fee exceeds saving", () => {
    expect(operationalRoi({ ...base, efficiencyGainPct: 5 }).paybackMonths).toBe(Infinity);
  });
  it("gap priority", () => {
    expect(gapPriority(3, "no")).toBe("Critical");
    expect(gapPriority(3, "partial")).toBe("High");
    expect(gapPriority(1, "no")).toBe("Medium");
  });
});

import { TIER_DEFAULTS, tierDefaults } from "@/lib/calculators";
describe("tier fee defaults", () => {
  it("uses the agreed KES prices", () => {
    expect(TIER_DEFAULTS.starter).toMatchObject({ setupFee: 75_000, monthlyFee: 15_000 });
    expect(TIER_DEFAULTS.growth).toMatchObject({ setupFee: 180_000, monthlyFee: 35_000 });
    expect(TIER_DEFAULTS.enterprise).toMatchObject({ setupFee: 350_000, monthlyFee: 65_000 });
  });
  it("scales to USD at ~130 KES per USD", () => {
    const g = tierDefaults("growth", "USD");
    expect(g.setupFee).toBeCloseTo(180_000 / 130, -2);
    expect(g.monthlyFee).toBeCloseTo(35_000 / 130, -1);
    expect(tierDefaults("starter", "KES").setupFee).toBe(75_000);
  });
});
