// Client-specific KPIs mapped from extra import columns. Pure and client-safe.
import { formatMoney, type Currency } from "./calculators";

export type CustomUnit = "currency" | "number" | "percent";
export const UNIT_LABEL: Record<CustomUnit, string> = { currency: "Currency", number: "Number", percent: "Percentage" };
/** One custom mapping row: a file column saved under the user's own metric label. */
export interface CustomField { column: string; label: string; unit: CustomUnit }
export interface CustomValue { label: string; unit: CustomUnit; value: number }
export type CustomMetrics = Record<string, CustomValue>;
export interface CustomMetricDef { key: string; label: string; unit: CustomUnit }

const isUnit = (u: unknown): u is CustomUnit => u === "currency" || u === "number" || u === "percent";
export const customKey = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

/** Problems that stop a custom mapping from being used. usedColumns = columns already mapped to standard fields. */
export function customFieldErrors(fields: CustomField[], headers: string[], usedColumns: string[]): string[] {
  const out: string[] = [];
  const cols = new Set(usedColumns), keys = new Set<string>();
  for (const f of fields) {
    const name = f.label.trim() || "custom metric";
    if (!f.column) out.push(`Choose a file column for "${name}".`);
    else if (!headers.includes(f.column)) out.push(`Column "${f.column}" is not in this file.`);
    else if (cols.has(f.column)) out.push(`Column "${f.column}" is mapped more than once.`);
    if (f.column) cols.add(f.column);
    const key = customKey(f.label);
    if (!key) out.push(`Enter a metric label${f.column ? ` for column "${f.column}"` : ""}.`);
    else if (keys.has(key)) out.push(`Metric label "${f.label.trim()}" is used more than once.`);
    if (key) keys.add(key);
  }
  return out;
}

export function readCustomFields(raw: unknown): CustomField[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const column = o["column"], label = o["label"], unit = o["unit"];
    return typeof column === "string" && typeof label === "string" && isUnit(unit) ? [{ column, label, unit }] : [];
  });
}

export function readCustomMetrics(raw: unknown): CustomMetrics {
  const out: CustomMetrics = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, x] of Object.entries(raw as Record<string, unknown>)) {
    const o = (x ?? {}) as Record<string, unknown>;
    const value = Number(o["value"]), label = o["label"], unit = o["unit"];
    if (typeof label === "string" && isUnit(unit) && Number.isFinite(value)) out[k] = { label, unit, value };
  }
  return out;
}

/** New values win; custom metrics already saved for the record but absent from this file are kept. */
export function mergeCustomMetrics(existing: CustomMetrics | undefined, incoming: CustomMetrics): CustomMetrics {
  return { ...(existing ?? {}), ...incoming };
}

interface CustomRow { branch_id: string; period: string; custom_metrics: CustomMetrics }
/** Every custom KPI the organization has data for, sorted by label. */
export function customMetricDefs(rows: CustomRow[]): CustomMetricDef[] {
  const m = new Map<string, CustomMetricDef>();
  for (const r of [...rows].sort((a, b) => a.period.localeCompare(b.period))) for (const [key, v] of Object.entries(r.custom_metrics)) m.set(key, { key, label: v.label, unit: v.unit });
  return [...m.values()].sort((a, b) => a.label.localeCompare(b.label));
}
export function customByBranch(rows: CustomRow[], period: string | undefined): Record<string, CustomMetrics> {
  const out: Record<string, CustomMetrics> = {};
  for (const r of rows) if (r.period === period) out[r.branch_id] = r.custom_metrics;
  return out;
}
export function formatCustom(v: CustomValue | undefined, cur: Currency): string {
  if (!v) return "—";
  if (v.unit === "currency") return formatMoney(v.value, cur);
  if (v.unit === "percent") return `${v.value.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
  return v.value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
