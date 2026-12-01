// Pure helpers for brand theming and report export. Client-safe.
import { bestTextColor, contrastRatio, isHex } from "./calculators";

export const DEFAULT_BRAND = { primary: "#0B1F4D", secondary: "#1E6F5C", accent: "#F2A93B" };
export const BRAND_PRESETS: { name: string; primary: string; secondary: string; accent: string }[] = [
  { name: "Meridian Navy", ...DEFAULT_BRAND },
  { name: "Savanna", primary: "#3D2C1E", secondary: "#8A6A3B", accent: "#E0A526" },
  { name: "Emerald Board", primary: "#0F3D33", secondary: "#2E7D64", accent: "#C9A227" },
  { name: "Crimson Ledger", primary: "#6B0F1A", secondary: "#2D3142", accent: "#E4572E" },
  { name: "Graphite", primary: "#1F2328", secondary: "#57606A", accent: "#0969DA" },
  { name: "Ocean", primary: "#0A4D68", secondary: "#088395", accent: "#05BFDB" },
];

const expand = (h: string) => (h.length === 4 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h).toUpperCase();
export function normalizeHex(v: string | null | undefined, fallback: string) {
  return v && isHex(v) ? expand(v) : fallback;
}

/** Brand CSS custom properties with an automatically readable on-primary text colour. */
export function brandVars(primary: string, secondary: string, accent: string) {
  return {
    "--brand-primary": primary,
    "--brand-secondary": secondary,
    "--brand-accent": accent,
    "--brand-on-primary": bestTextColor(primary),
    "--brand-on-secondary": bestTextColor(secondary),
    "--brand-on-accent": bestTextColor(accent),
  } as Record<string, string>;
}

export interface ContrastWarning { level: "fail" | "warn"; message: string }
/** Warnings for brand colours that will be hard to read in reports. */
export function brandContrastWarnings(primary: string, secondary: string, accent: string): ContrastWarning[] {
  const out: ContrastWarning[] = [];
  const check = (bg: string, label: string) => {
    const r = contrastRatio(bg, bestTextColor(bg));
    if (r < 3) out.push({ level: "fail", message: `${label} has low contrast with any text colour (${r.toFixed(1)}:1). Choose a darker or lighter shade.` });
    else if (r < 4.5) out.push({ level: "warn", message: `${label} text only meets the large-text standard (${r.toFixed(1)}:1).` });
  };
  check(primary, "Primary colour");
  check(secondary, "Secondary colour");
  const headingOnWhite = contrastRatio(primary, "#FFFFFF");
  if (headingOnWhite < 3) out.push({ level: "fail", message: `Primary is too light for headings on a white page (${headingOnWhite.toFixed(1)}:1).` });
  if (contrastRatio(accent, primary) < 1.5) out.push({ level: "warn", message: "Accent is almost the same as primary, so the accent stripe will barely show." });
  return out;
}

export type SectionKey = "commentary" | "kpis" | "trend" | "callouts" | "branches" | "simulations";
export const SECTION_LABELS: Record<SectionKey, string> = {
  commentary: "Executive commentary",
  kpis: "Executive KPI Summary",
  trend: "Revenue trend chart",
  callouts: "Anomaly & Risk Callouts",
  branches: "Branch Breakdown Table",
  simulations: "Simulator / Audit Results",
};
export interface ReportSettings { sections: Record<SectionKey, boolean>; commentary: string; preparedBy: string; reportDate: string; /** keys of custom client KPIs shown in the branch table */ customMetrics: string[] }
export function defaultReportSettings(preparedBy = ""): ReportSettings {
  return {
    sections: { commentary: false, kpis: true, trend: true, callouts: true, branches: true, simulations: true },
    commentary: "", preparedBy, reportDate: new Date().toISOString().slice(0, 10), customMetrics: [],
  };
}
export function readSettings(raw: unknown, preparedBy = ""): ReportSettings {
  const d = defaultReportSettings(preparedBy);
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<ReportSettings>;
  return { ...d, ...r, sections: { ...d.sections, ...(r.sections ?? {}) }, customMetrics: Array.isArray(r.customMetrics) ? r.customMetrics.filter((k) => typeof k === "string") : [] };
}

export interface SummaryRow { section: string; label: string; value: string }
const neutralize = (v: string) => (/^[=+\-@\t\r]/.test(v) && !/^[+-]?[\d.,\s]+%?$/.test(v) ? `'${v}` : v);
export const csvCell = (raw: string) => { const v = neutralize(raw); return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
export function summaryToCsv(rows: SummaryRow[]) {
  return ["section,label,value", ...rows.map((r) => [r.section, r.label, r.value].map(csvCell).join(","))].join("\n") + "\n";
}
