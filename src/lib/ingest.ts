// Client-safe parsing, mapping and validation for CSV/JSON imports.
import { customKey, type CustomField, type CustomMetrics } from "./custom-metrics";
export type Target = "monthly_metrics" | "receivables";
export interface FieldDef { key: string; label: string; type: "text" | "number" | "date" | "bool" | "branch"; required: boolean; aliases: string[] }

export const FIELDS: Record<Target, FieldDef[]> = {
  monthly_metrics: [
    { key: "branch", label: "Branch", type: "branch", required: true, aliases: ["branch", "branch name", "location", "site", "branch code"] },
    { key: "period", label: "Date / month", type: "date", required: true, aliases: ["period", "month", "date"] },
    { key: "revenue", label: "Revenue", type: "number", required: true, aliases: ["revenue", "sales", "turnover"] },
    { key: "overhead", label: "Expenses / overhead", type: "number", required: false, aliases: ["overhead", "opex", "fixed costs", "expenses", "costs", "operating expenses"] },
    { key: "receivables_balance", label: "Receivables balance", type: "number", required: false, aliases: ["receivables", "receivables balance", "debtors", "ar", "receivables_balance"] },
    { key: "orders", label: "Volume (orders)", type: "number", required: false, aliases: ["orders", "transactions", "jobs", "volume", "units"] },
    { key: "utilization_pct", label: "Score / utilisation %", type: "number", required: false, aliases: ["utilization", "utilisation", "utilization_pct", "score", "utilisation %"] },
    { key: "revenue_target", label: "Revenue target", type: "number", required: false, aliases: ["target", "revenue target", "budget"] },
    { key: "gross_margin_pct", label: "Gross margin %", type: "number", required: false, aliases: ["gross margin", "gm", "margin", "gross margin %", "gross_margin_pct"] },
    { key: "cash_balance", label: "Cash balance", type: "number", required: false, aliases: ["cash", "cash balance", "cash_balance"] },
    { key: "headcount", label: "Headcount", type: "number", required: false, aliases: ["headcount", "staff", "employees"] },
  ],
  receivables: [
    { key: "branch", label: "Branch", type: "branch", required: true, aliases: ["branch", "branch name", "location", "branch code"] },
    { key: "customer", label: "Customer", type: "text", required: true, aliases: ["customer", "client", "debtor"] },
    { key: "invoice_no", label: "Invoice number", type: "text", required: true, aliases: ["invoice", "invoice no", "invoice number", "invoice_no", "ref"] },
    { key: "amount", label: "Amount", type: "number", required: true, aliases: ["amount", "balance", "value", "total"] },
    { key: "issued_on", label: "Issued on", type: "date", required: true, aliases: ["issued", "issued on", "invoice date", "issued_on", "date"] },
    { key: "due_on", label: "Due on", type: "date", required: true, aliases: ["due", "due date", "due on", "due_on"] },
    { key: "paid", label: "Paid", type: "bool", required: false, aliases: ["paid", "status", "settled"] },
  ],
};

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  const [head, ...body] = rows;
  if (!head) return [];
  const h = head.map((x) => x.trim());
  return body.map((r) => Object.fromEntries(h.map((k, i) => [k, (r[i] ?? "").trim()])));
}

export function parseJson(text: string): Record<string, string>[] {
  const v: unknown = JSON.parse(text);
  const arr = Array.isArray(v) ? v : v && typeof v === "object" && Array.isArray((v as Record<string, unknown>)["rows"]) ? (v as Record<string, unknown[]>)["rows"]! : null;
  if (!arr) throw new Error("JSON must be an array of objects, or { \"rows\": [...] }.");
  return arr.map((o) => Object.fromEntries(Object.entries((o ?? {}) as Record<string, unknown>).map(([k, x]) => [k, x == null ? "" : String(x)])));
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();
export function autoMap(target: Target, headers: string[]) {
  const map: Record<string, string> = {};
  for (const f of FIELDS[target]) {
    const h = headers.find((x) => f.aliases.includes(norm(x)) || norm(x) === norm(f.key));
    if (h) map[f.key] = h;
  }
  return map;
}

/** Saved organization mapping applied to a new file: saved columns that exist in the file win over auto-matching. */
export function applyTemplate(target: Target, headers: string[], tpl: { column_map: Record<string, string>; custom_fields: CustomField[] } | null | undefined) {
  const map = autoMap(target, headers);
  if (!tpl) return { map, custom: [] as CustomField[] };
  const known = new Set(FIELDS[target].map((f) => f.key));
  for (const [k, col] of Object.entries(tpl.column_map)) if (known.has(k) && headers.includes(col)) map[k] = col;
  const custom = target === "monthly_metrics" ? tpl.custom_fields.filter((f) => headers.includes(f.column)) : [];
  const taken = new Set(custom.map((f) => f.column));
  for (const [k, col] of Object.entries(map)) if (taken.has(col)) delete map[k];
  return { map, custom };
}

export function toNumber(v: string) {
  const n = Number(v.replace(/[,\s%]|KES|KSh|USD|\$|£|€/gi, ""));
  return Number.isFinite(n) ? n : null;
}
export function toDate(v: string): string | null {
  const s = v.trim();
  if (/^\d{4}-\d{2}$/.test(s)) return `${s}-01`;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); // DD/MM/YYYY
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export interface Branch { id: string; name: string; code: string | null }
export interface CheckedRow { index: number; values: Record<string, unknown>; errors: string[]; flags: string[] }

/** Sample CSV template for each import type (branch names come from the active organization). */
export function sampleCsv(target: Target, branchNames: string[]): string {
  const b = branchNames.length ? branchNames.slice(0, 2) : ["Nairobi CBD", "Mombasa"];
  if (target === "receivables") return [
    "branch,customer,invoice_no,amount,issued_on,due_on,paid",
    `${b[0]},Acme Ltd,INV-1001,250000,2026-09-01,2026-09-30,no`,
    `${b[b.length - 1]},Baraka Traders,INV-1002,118500,2026-09-05,2026-10-05,yes`,
  ].join("\n") + "\n";
  return [
    "date,branch,revenue,revenue_target,expenses,gross_margin_pct,receivables,volume,score,headcount,cash_balance",
    `2026-09,${b[0]},8450000,9000000,2900000,36,3100000,1240,78,42,15000000`,
    `2026-09,${b[b.length - 1]},6120000,6000000,2150000,33,1800000,910,71,31,9800000`,
  ].join("\n") + "\n";
}

export interface ValidateOptions { defaultBranchId?: string | null; customFields?: CustomField[] }

export function validate(target: Target, rows: Record<string, string>[], map: Record<string, string>, branches: Branch[], existingKeys: Set<string>, opts: ValidateOptions = {}): CheckedRow[] {
  const fields = FIELDS[target];
  const seen = new Set<string>();
  const out: CheckedRow[] = rows.map((raw, index) => {
    const values: Record<string, unknown> = {};
    const errors: string[] = [], flags: string[] = [];
    const missingOptional: string[] = [];
    for (const f of fields) {
      const src = map[f.key];
      const v = src ? (raw[src] ?? "") : "";
      if (!v) {
        if (f.type === "branch" && opts.defaultBranchId) { values["branch_id"] = opts.defaultBranchId; continue; }
        if (f.required) errors.push(`${f.label} is missing`);
        else if (src) missingOptional.push(f.label);
        continue;
      }
      if (f.type === "number") { const n = toNumber(v); if (n === null) errors.push(`${f.label} "${v}" is not a valid number`); else values[f.key] = n; }
      else if (f.type === "date") { const d = toDate(v); if (!d) errors.push(`${f.label} "${v}" is not a valid date`); else values[f.key] = f.key === "period" ? d.slice(0, 7) + "-01" : d; }
      else if (f.type === "bool") values[f.key] = /^(y|yes|true|1|paid|settled)$/i.test(v);
      else if (f.type === "branch") {
        const b = branches.find((x) => x.name.toLowerCase() === v.toLowerCase() || (x.code ?? "").toLowerCase() === v.toLowerCase());
        if (!b) errors.push(`Unknown branch "${v}"`); else values["branch_id"] = b.id;
      } else values[f.key] = v;
    }
    if (target === "monthly_metrics" && opts.customFields?.length) {
      const custom: CustomMetrics = {};
      for (const c of opts.customFields) {
        const v = raw[c.column] ?? "";
        if (!v) { missingOptional.push(c.label); continue; }
        const n = toNumber(v);
        if (n === null) errors.push(`${c.label} "${v}" is not a valid number`);
        else custom[customKey(c.label)] = { label: c.label.trim(), unit: c.unit, value: n };
      }
      values["custom_metrics"] = custom;
    }
    if (missingOptional.length) flags.push(`Missing: ${missingOptional.join(", ")}`);
    const key = target === "monthly_metrics" ? `${values["branch_id"]}|${values["period"]}` : `${values["invoice_no"]}`;
    if (!errors.length) {
      if (seen.has(key)) errors.push("Duplicate of an earlier row in this file");
      else if (existingKeys.has(key)) flags.push("Possible duplicate — already imported, will be updated");
      seen.add(key);
    }
    if (typeof values["amount"] === "number" && values["amount"] < 0) errors.push("Amount cannot be negative");
    for (const k of ["revenue", "overhead", "receivables_balance", "orders", "headcount", "cash_balance"]) {
      if (typeof values[k] === "number" && (values[k] as number) < 0) flags.push(`Negative ${fields.find((f) => f.key === k)?.label ?? k}`);
    }
    if (typeof values["gross_margin_pct"] === "number" && (values["gross_margin_pct"] < -100 || values["gross_margin_pct"] > 100)) errors.push("Gross margin must be between -100 and 100");
    if (typeof values["utilization_pct"] === "number" && (values["utilization_pct"] < 0 || values["utilization_pct"] > 100)) errors.push("Score / utilisation must be between 0 and 100");
    return { index, values, errors, flags };
  });
  // outliers: value more than 3x (or under a tenth of) the median of its column
  const numKey = target === "monthly_metrics" ? "revenue" : "amount";
  const nums = out.filter((r) => !r.errors.length).map((r) => Number(r.values[numKey])).sort((a, b) => a - b);
  const median = nums[Math.floor(nums.length / 2)] ?? 0;
  if (nums.length >= 5 && median > 0) for (const r of out) {
    const v = Number(r.values[numKey]);
    if (!r.errors.length && (v > median * 3 || v < median / 10)) r.flags.push(`Outlier ${numKey} vs the rest of the file`);
  }
  return out;
}

/** Rows to save: no errors, and not excluded by the user. */
export function rowsToCommit(checked: CheckedRow[], excluded: Set<number>) {
  return checked.filter((r) => !r.errors.length && !excluded.has(r.index));
}
