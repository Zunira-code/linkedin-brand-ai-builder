// Pure, client-safe formulas for the three simulators and brand contrast.
export type Currency = "KES" | "USD" | "GBP" | "EUR";
export const CURRENCIES: Currency[] = ["KES", "USD", "GBP", "EUR"];

export function formatMoney(v: number, c: Currency) {
  return new Intl.NumberFormat("en-KE", { style: "currency", currency: c, maximumFractionDigits: 0 }).format(
    Number.isFinite(v) ? v : 0,
  );
}

/* 1. Manual reporting ROI */
export interface RoiInput {
  branches: number;
  staff: number;
  hoursPerWeek: number; // per staff member
  hourlyCost: number;
  errorRate: number; // % rework on top of manual hours
  automationPct: number; // % of manual hours removed by the platform
  annualPlatformCost: number;
}
export function reportingRoi(i: RoiInput) {
  const weeks = 48;
  const baseHours = i.staff * i.hoursPerWeek * weeks;
  const reworkHours = baseHours * (i.errorRate / 100);
  const currentHours = baseHours + reworkHours;
  const costOfInaction = currentHours * i.hourlyCost;
  const hoursSaved = baseHours * (i.automationPct / 100) + reworkHours * 0.8;
  const moneySaved = hoursSaved * i.hourlyCost;
  const netSavings = moneySaved - i.annualPlatformCost;
  const roiPct = i.annualPlatformCost > 0 ? (netSavings / i.annualPlatformCost) * 100 : 0;
  const monthlySaving = moneySaved / 12;
  const paybackMonths = monthlySaving > 0 ? i.annualPlatformCost / monthlySaving : Infinity;
  return {
    currentHours,
    costOfInaction,
    hoursSaved,
    moneySaved,
    netSavings,
    roiPct,
    paybackMonths,
    afterCost: costOfInaction - moneySaved + i.annualPlatformCost,
  };
}

/* 1b. Operational savings ROI (volume/headcount based) */
export type ImplementationTier = "starter" | "growth" | "enterprise";
/** Default implementation fees per tier, in KES. Overridable in the calculator. */
export const TIER_DEFAULTS: Record<ImplementationTier, { label: string; setupFee: number; monthlyFee: number }> = {
  starter: { label: "Starter", setupFee: 75_000, monthlyFee: 15_000 },
  growth: { label: "Growth", setupFee: 180_000, monthlyFee: 35_000 },
  enterprise: { label: "Enterprise", setupFee: 350_000, monthlyFee: 65_000 },
};
/** Approximate KES per unit of currency for quoting defaults only (baseline 130 KES = 1 USD). Not live FX. */
export const KES_PER_UNIT: Record<Currency, number> = { KES: 1, USD: 130, GBP: 165, EUR: 140 };
/** Converts a KES amount to a "nice" rounded quote in another currency. */
export function scaleFromKes(kes: number, c: Currency) {
  if (c === "KES") return kes;
  const v = kes / KES_PER_UNIT[c];
  const step = v >= 1000 ? 50 : v >= 100 ? 5 : 1;
  return Math.round(v / step) * step;
}
export function tierDefaults(t: ImplementationTier, c: Currency) {
  const d = TIER_DEFAULTS[t];
  return { setupFee: scaleFromKes(d.setupFee, c), monthlyFee: scaleFromKes(d.monthlyFee, c) };
}
export interface OpsRoiInput {
  mode: "hours" | "unit";
  headcount: number;
  hoursPerPersonMonth: number;
  hourlyCost: number;
  monthlyVolume: number;
  costPerUnit: number;
  efficiencyGainPct: number;
  setupFee: number;
  monthlyFee: number;
}
export function operationalRoi(i: OpsRoiInput) {
  const currentMonthly = i.mode === "hours" ? i.headcount * i.hoursPerPersonMonth * i.hourlyCost : i.monthlyVolume * i.costPerUnit;
  const grossMonthlySaving = currentMonthly * (i.efficiencyGainPct / 100);
  const netMonthlySaving = grossMonthlySaving - i.monthlyFee;
  const annualSaving = netMonthlySaving * 12;
  const paybackMonths = netMonthlySaving > 0 ? i.setupFee / netMonthlySaving : Infinity;
  const afterMonthly = currentMonthly - grossMonthlySaving + i.monthlyFee;
  const firstYearCost = i.setupFee + i.monthlyFee * 12;
  const firstYearRoiPct = firstYearCost > 0 ? ((grossMonthlySaving * 12 - firstYearCost) / firstYearCost) * 100 : 0;
  const hoursFreedMonthly = i.mode === "hours" ? i.headcount * i.hoursPerPersonMonth * (i.efficiencyGainPct / 100) : 0;
  return { currentMonthly, grossMonthlySaving, netMonthlySaving, annualSaving, paybackMonths, afterMonthly, firstYearRoiPct, hoursFreedMonthly };
}

/* 2. Margin / break-even / runway */
export interface MarginInput {
  monthlyRevenue: number;
  grossMarginPct: number;
  fixedOverhead: number;
  overdueReceivables: number;
  cashOnHand: number;
  overheadChangePct: number; // negative = reduction
  collectionImprovementPct: number; // % of overdue collected
  newBranch: boolean;
  newBranchRevenue: number;
  newBranchOverhead: number;
}
export function marginScenario(i: MarginInput) {
  const base = calcMargin(i.monthlyRevenue, i.grossMarginPct, i.fixedOverhead, i.cashOnHand);
  const revenue = i.monthlyRevenue + (i.newBranch ? i.newBranchRevenue : 0);
  const overhead = i.fixedOverhead * (1 + i.overheadChangePct / 100) + (i.newBranch ? i.newBranchOverhead : 0);
  const cashRecovered = i.overdueReceivables * (i.collectionImprovementPct / 100);
  const scenario = calcMargin(revenue, i.grossMarginPct, overhead, i.cashOnHand + cashRecovered);
  return { base, scenario, cashRecovered };
}
function calcMargin(revenue: number, gm: number, overhead: number, cash: number) {
  const grossProfit = revenue * (gm / 100);
  const netProfit = grossProfit - overhead;
  const netMarginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;
  const breakEvenRevenue = gm > 0 ? overhead / (gm / 100) : Infinity;
  const runwayMonths = netProfit >= 0 ? Infinity : cash / -netProfit;
  return { revenue, overhead, netProfit, netMarginPct, breakEvenRevenue, runwayMonths };
}

/* 3. Compliance readiness */
export type Answer = "yes" | "partial" | "no";
export interface ComplianceItem { id: string; domain: string; text: string; weight: number; action: string; steps?: string[] }
export const COMPLIANCE_DOMAINS = ["Data privacy & consent", "Record retention", "Access governance", "Reporting cadence & controls"];
export const COMPLIANCE_ITEMS: ComplianceItem[] = [
  { id: "p1", domain: "Data privacy & consent", text: "Registered as data controller/processor with the regulator", weight: 3, action: "Complete regulator registration for data handling" },
  { id: "p2", domain: "Data privacy & consent", text: "Documented consent captured for customer data", weight: 3, action: "Introduce consent capture and records" },
  { id: "p3", domain: "Data privacy & consent", text: "Data protection impact assessments for new systems", weight: 2, action: "Run impact assessments before new systems go live" },
  { id: "r1", domain: "Record retention", text: "Written retention schedule for financial records", weight: 2, action: "Publish a retention schedule" },
  { id: "r2", domain: "Record retention", text: "Secure backups tested in the last 6 months", weight: 3, action: "Test backup restoration" },
  { id: "r3", domain: "Record retention", text: "Defined secure disposal of expired records", weight: 1, action: "Define secure disposal procedures" },
  { id: "a1", domain: "Access governance", text: "Role-based access to finance and HR systems", weight: 3, action: "Implement role-based access" },
  { id: "a2", domain: "Access governance", text: "Quarterly access reviews and leaver removal", weight: 2, action: "Schedule quarterly access reviews" },
  { id: "a3", domain: "Access governance", text: "Multi-factor authentication for admin accounts", weight: 3, action: "Enforce MFA on admin accounts" },
  { id: "c1", domain: "Reporting cadence & controls", text: "Branch reports reconciled to the general ledger monthly", weight: 3, action: "Automate monthly reconciliation" },
  { id: "c2", domain: "Reporting cadence & controls", text: "Segregation of duties between preparers and approvers", weight: 2, action: "Separate preparer and approver duties" },
  { id: "c3", domain: "Reporting cadence & controls", text: "Audit trail for changes to reported figures", weight: 2, action: "Enable an audit trail on reporting data" },
  { id: "c4", domain: "Reporting cadence & controls", text: "Branch results reported to leadership within 5 working days of month end", weight: 2, action: "Set a fixed month-end reporting calendar" },
];
/** Generic remediation steps by domain, used when an item has none of its own. */
export const DOMAIN_STEPS: Record<string, string[]> = {
  "Data privacy & consent": ["Name a data protection lead", "Map where personal data is stored", "Update privacy notices and consent forms"],
  "Record retention": ["List record types and legal retention periods", "Assign an owner per record type", "Review retention quarterly"],
  "Access governance": ["Inventory system accounts and owners", "Remove shared and leaver accounts", "Document approval for new access"],
  "Reporting cadence & controls": ["Agree a monthly close calendar", "Assign preparer and reviewer per report", "Log and approve every adjustment"],
};
export type GapPriority = "Critical" | "High" | "Medium";
/** Priority from item weight and answer: missing weight-3 controls are Critical. */
export function gapPriority(weight: number, answer: Answer): GapPriority {
  const gap = weight * (1 - (answer === "partial" ? 0.5 : answer === "yes" ? 1 : 0));
  return gap >= 3 ? "Critical" : gap >= 1.5 ? "High" : "Medium";
}
const ANSWER_VALUE: Record<Answer, number> = { yes: 1, partial: 0.5, no: 0 };
export function complianceScore(answers: Record<string, Answer>, branches: number) {
  let got = 0, max = 0;
  const domains = COMPLIANCE_DOMAINS.map((d) => {
    const items = COMPLIANCE_ITEMS.filter((x) => x.domain === d);
    let g = 0, m = 0;
    for (const it of items) { m += it.weight; g += it.weight * ANSWER_VALUE[answers[it.id] ?? "no"]; }
    got += g; max += m;
    return { domain: d, score: m ? Math.round((g / m) * 100) : 0 };
  });
  // complexity penalty: more branches = harder to control, up to -10
  const penalty = Math.min(10, Math.max(0, (branches - 1) * 1));
  const raw = max ? (got / max) * 100 : 0;
  const score = Math.max(0, Math.round(raw - (raw < 100 ? penalty : 0)));
  const tier: "Low" | "Moderate" | "High" = score >= 75 ? "Low" : score >= 50 ? "Moderate" : "High";
  const actions = COMPLIANCE_ITEMS.filter((it) => (answers[it.id] ?? "no") !== "yes")
    .map((it) => {
      const ans = answers[it.id] ?? "no";
      return { ...it, answer: ans, gap: it.weight * (1 - ANSWER_VALUE[ans]), priority: gapPriority(it.weight, ans), steps: it.steps ?? DOMAIN_STEPS[it.domain] ?? [] };
    })
    .sort((a, b) => b.gap - a.gap);
  return { score, tier, domains, gaps: actions, actions: actions.slice(0, 5) };
}

/* WCAG contrast */
function lum(hex: string) {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const rgb = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
}
export function contrastRatio(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
export function bestTextColor(bg: string) {
  return contrastRatio(bg, "#FFFFFF") >= contrastRatio(bg, "#0B1220") ? "#FFFFFF" : "#0B1220";
}
export function isHex(v: string) { return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v); }
