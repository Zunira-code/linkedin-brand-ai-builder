import { describe, it, expect } from "vitest";
import { brandContrastWarnings, brandVars, readSettings, summaryToCsv } from "@/lib/report-export";

describe("report export & branding", () => {
  it("picks readable on-primary text", () => {
    expect(brandVars("#0B1F4D", "#1E6F5C", "#F2A93B")["--brand-on-primary"]).toBe("#FFFFFF");
    expect(brandVars("#F7E26B", "#1E6F5C", "#F2A93B")["--brand-on-primary"]).toBe("#0B1220");
  });
  it("warns on hard-to-read combinations", () => {
    expect(brandContrastWarnings("#0B1F4D", "#1E6F5C", "#F2A93B")).toEqual([]);
    expect(brandContrastWarnings("#FFFF66", "#1E6F5C", "#F2A93B").some((w) => w.level === "fail")).toBe(true);
  });
  it("fills missing report settings with defaults", () => {
    const s = readSettings({ sections: { kpis: false } });
    expect(s.sections.kpis).toBe(false);
    expect(s.sections.callouts).toBe(true);
  });
  it("escapes CSV cells", () => {
    expect(summaryToCsv([{ section: "KPI", label: "Revenue, total", value: 'say "hi"' }])).toBe('section,label,value\nKPI,"Revenue, total","say ""hi"""\n');
  });
});

import { csvCell as cell } from "@/lib/report-export";
describe("csv formula neutralization", () => {
  it("prefixes formula-leading text", () => { expect(cell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)"); expect(cell("@SUM(A1)")).toBe("'@SUM(A1)"); });
  it("keeps plain negative numbers", () => { expect(cell("-12.5%")).toBe("-12.5%"); });
});
