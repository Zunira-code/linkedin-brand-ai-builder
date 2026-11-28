import type { CSSProperties, ReactNode } from "react";
import { brandVars, DEFAULT_BRAND, normalizeHex } from "@/lib/report-export";

/** Scopes per-client brand CSS custom properties to a report or brand preview container. */
export function BrandScope({ primary, secondary, accent, className = "", children, as: Tag = "div" }: {
  primary?: string | null; secondary?: string | null; accent?: string | null; className?: string; children: ReactNode; as?: "div" | "article";
}) {
  const style = brandVars(normalizeHex(primary, DEFAULT_BRAND.primary), normalizeHex(secondary, DEFAULT_BRAND.secondary), normalizeHex(accent, DEFAULT_BRAND.accent));
  return <Tag className={`brand-scope ${className}`} style={style as CSSProperties}>{children}</Tag>;
}

export type StatusTone = "healthy" | "warning" | "critical";
export function StatusBadge({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  const cls = { healthy: "status-healthy", warning: "status-warning", critical: "status-critical" }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}
