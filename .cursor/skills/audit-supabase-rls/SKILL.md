---
name: audit-supabase-rls
description: >-
  Audits Supabase database migrations for proper Row Level Security (RLS)
  policies and direct API access vectors.
modeSlugs:
  - security
---

# Skill: Supabase RLS & API Security Auditor

Use this skill when Supabase is introduced or changed.

## Pre-production migrations

Report intake is not live on a shared remote yet. Prefer **editing/squashing** `supabase/migrations/*_report_intake_schema.sql` over adding new timestamped scripts for local table/RLS changes. Stack new migrations only after a real remote has applied the schema.

## Inspection checklist

1. **RLS enabled** on every non-public table.
2. **Policy coverage** for SELECT/INSERT/UPDATE/DELETE as required.
3. **Anon key** limited to intended public/read paths.
4. **Service role key** only in trusted host/server environment — never in Vue/`@shared/api` browser-facing code.

## Output format

Write the **user-facing audit report in German**. Keep file paths and code identifiers unchanged. Use severity labels `Kritisch` / `Hoch` / `Mittel` / `Niedrig` / `Hinweis`.

List flaws with file paths, lines, severity, and recommended fixes.

## GitHub filing (recurring cycle)

When filing findings for the recurring cycle ([#54](https://github.com/AK2083/JudoSphere/issues/54), runbook `docs/recurring-audit-cycle.md`):

- Open **exactly one** GitHub **Bug** for this skill if there are findings (never one Bug per finding).
- Put **all** findings in that Bug body as numbered sections (`### 1. …`, `### 2. …`, …).
- Bug **title and body must be English**. Severity in the Bug: `Critical` / `High` / `Medium` / `Low` / `Note`.
- Title shape: `Bug: audit-supabase-rls — cycle findings <YYYY-MM-DD>`.
- Relate the Bug to **#54**. Do not relate Tasks to Bugs unless asked.
- If there are no findings, do not open a Bug; say “no findings” in the cycle summary / chat report.
