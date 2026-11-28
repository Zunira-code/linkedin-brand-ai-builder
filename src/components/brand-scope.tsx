import type { CSSProperties, ReactNode } from "react";
import { bestTextColor } from "@/lib/calculators";

/** Scopes per-client brand CSS custom properties to a report or brand preview container. */
export function BrandScope({ primary, secondary, accent, className = "", children }: {
  primary?: string | null; secondary?: string | null; accent?: string | null; className?: string; children: ReactNode;
}) {
  const hex = (v?: string | null) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);
  const style: Record<string, string> = {};
  if (hex(primary)) { style["--brand-primary"] = primary!; style["--brand-on-primary"] = bestTextColor(primary!); }
  if (hex(secondary)) style["--brand-secondary"] = secondary!;
  if (hex(accent)) style["--brand-accent"] = accent!;
  return <div className={`brand-scope ${className}`} style={style as CSSProperties}>{children}</div>;
}

export type StatusTone = "healthy" | "warning" | "critical";
export function StatusBadge({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  const cls = { healthy: "status-healthy", warning: "status-warning", critical: "status-critical" }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}
