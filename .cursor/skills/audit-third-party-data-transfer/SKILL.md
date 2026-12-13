---
name: audit-third-party-data-transfer
description: >-
  Audits external data transfers (Supabase, external APIs, export files) for
  role authorization and privacy compliance.
modeSlugs:
  - compliance
---

# Skill: Third-Party Data Transfer Auditor

Use this skill when implementing endpoints that send data externally or generate exports (PDF/Excel/CSV).

## Inspection checklist

1. Identify payloads sent to Supabase/APIs/third parties.
2. Confirm authorization at a trusted layer (Tauri host and/or Supabase RLS) before dispatch.
3. Export minimization: exclude non-public fields unless permitted.
4. Ensure private member data is not rendered publicly without authorization.

## Output format

Write the **user-facing audit report in German**. Keep file paths and code identifiers unchanged. Use severity labels `Kritisch` / `Hoch` / `Mittel` / `Niedrig` / `Hinweis`.

List flaws with file paths, lines, severity, and recommended fixes.

## GitHub filing (recurring cycle)

When filing findings for the recurring cycle ([#54](https://github.com/AK2083/JudoSphere/issues/54), runbook `docs/recurring-audit-cycle.md`):

- Open **exactly one** GitHub **Bug** for this skill if there are findings (never one Bug per finding).
- Put **all** findings in that Bug body as numbered sections (`### 1. …`, `### 2. …`, …).
- Bug **title and body must be English**. Severity in the Bug: `Critical` / `High` / `Medium` / `Low` / `Note`.
- Title shape: `Bug: audit-third-party-data-transfer — cycle findings <YYYY-MM-DD>`.
- Relate the Bug to **#54**. Do not relate Tasks to Bugs unless asked.
- If there are no findings, do not open a Bug; say “no findings” in the cycle summary / chat report.
