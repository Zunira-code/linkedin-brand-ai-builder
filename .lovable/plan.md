# Corporate Command Center — Implementation Blueprint

A multi-tenant platform where each client organization sees only its own branches, KPIs, simulations, imported data and branded reports. It fully replaces the current Nia Studio site and all Postpilot screens, features and data tables.

## 1. Tenancy model

```text
Platform (you, super admin)
 └── Organization (client tenant, own brand profile)
      ├── Branches (Nairobi HQ, Mombasa, ...)
      └── Members (user + role + optional branch scope)
           Admin          – full org control, billing, brand, users
           Executive      – read all branches, run simulator, build reports
           Branch Manager – read/write own branch(es) only
           Analyst        – import data, build reports, read assigned branches
```

- One user can belong to several organizations; an org switcher sits in the header.
- Only the platform super admin creates organizations and their first Admin; there is no public sign-up.
- No in-app payments for now; clients are invoiced manually.
- Money figures default to KES; each organization (and each simulator scenario) can switch to KES, USD, GBP or EUR. Amounts are shown in the selected currency (no live FX conversion).
- Invites by email; role and branch scope set at invite time.
- Demo organization is a real, isolated tenant flagged `is_demo`, so demo data never mixes with live data.

## 2. Data & security

Core tables (all carry `organization_id`; branch-level tables also carry `branch_id`):

```text
organizations, branches, org_members(user_id, org_id, role), member_branches
brand_profiles (logos light/dark, colors, header/footer/disclaimer)
kpi_targets, revenue_entries, receivables, cash_positions, workforce_metrics, ops_metrics
import_jobs, import_rows (staging), column_mappings (saved templates)
scenarios (inputs + outputs JSON), reports, report_blocks
anomalies (variance callouts), audit_log
```

Security rules:
- RLS on every table, policies `TO authenticated` only.
- Security-definer helpers: `user_org_ids()`, `org_role(org_id)`, `user_branch_ids(org_id)`; policies compare `organization_id in (select user_org_ids())`, plus branch filter for Branch Managers / scoped Analysts.
- Roles live in `org_members`, never on profiles; role changes only by org Admins.
- Writes that matter (commit import, invite, role change, export) go through authenticated server functions that re-check role server-side.
- Storage: per-org folders (`{org_id}/...`) with policies mirroring table access; logos via signed URLs.
- Audit log for imports, role changes and report exports.

## 3. Modules

**Executive Command Center**
- KPI cards: revenue vs. target, gross margin, overdue receivables (aging 30/60/90+), cash runway (months), headcount, utilization, ops throughput.
- Filters: date range, branch(es), region, metric — kept in the URL so views are shareable.
- Drill-down: org → branch → period → underlying rows.
- Variance callouts: rule-based flags (e.g. >10% below target, receivables spike, runway < 3 months) plus an AI one-paragraph summary of the top movements.

**Simulator — three calculators** (each currency-aware, saved as scenarios, with "Push to Branded Report")
1. Manual Reporting Cost-Savings (ROI)
   - Inputs: branches/departments, staff involved, manual hours/week, fully-loaded hourly cost, error/rework rate %.
   - Outputs: annual Cost of Inaction, hours and money saved per year, net ROI %, payback in months, before-vs-after chart.
2. Multi-Branch Margin, Break-Even & Cash Runway
   - Inputs: monthly revenue, gross margin %, fixed overhead, overdue receivables, cash on hand; sliders for overhead change, collection improvement, new-branch toggle.
   - Outputs: monthly net profit, break-even revenue, cash recovered from receivables, runway in months, baseline vs scenario.
3. Compliance Readiness Scorer
   - Weighted checklist (Yes / Partial / No) across data privacy & consent, record retention, access governance, reporting controls; plus org size / branch count.
   - Outputs: score 0–100, risk tier (Low / Moderate / High), domain bar chart, top prioritized actions.
- All formulas live in one tested module; report blocks store a snapshot of inputs and outputs.

**Data Ingestion & Normalization**
- Upload CSV or JSON → auto-detect columns → map to target fields (save mapping as template).
- Validation: types, required fields, date/currency formats, unknown branches.
- Flags: duplicates (by key fields), outliers vs. history.
- Clean preview with row-level errors; commit is all-or-nothing into live tables.

**Brand Profile & Report Studio**
- Logo upload (light and dark variants), primary/secondary/accent hex.
- Automatic WCAG contrast check and suggested text color per background.
- Custom header, footer, disclaimer.
- Report builder: drag KPI blocks, charts, scenarios, text; live preview.
- Print-accurate A4/Letter styling and PDF export.

**Demo Mode**
- Header toggle switches into a seeded demo organization (several branches, 12–24 months of realistic data).
- Read-write sandbox that can be reset; live tenants untouched.

## 4. Build order

0. Remove Nia Studio and Postpilot (pages, features, images, tables).
1. Tenancy, roles, invites, RLS helpers, org switcher.
2. Data tables + Ingestion module (feeds everything else).
3. Demo org seed.
4. Executive Command Center.
5. Simulator.
6. Brand Profile + Report Studio + PDF export.
7. Audit log, security scan, tests for formulas and access rules.

## Technical details

- Stack: existing TanStack Start app + Lovable Cloud (database, auth, storage, server functions).
- Charts: Recharts. PDF: browser print stylesheet with optional server-side PDF later.
- AI summaries via Lovable AI Gateway default model, server-side only.
- Tests: formula unit tests (ROI, NPV, risk score, contrast), RLS cross-tenant isolation checks.
