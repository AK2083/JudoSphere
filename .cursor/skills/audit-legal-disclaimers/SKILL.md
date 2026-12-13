---
name: audit-legal-disclaimers
description: >-
  Scans code, documentation, and UI text for illegal compliance claims, missing
  operator disclaimers, or license violations.
modeSlugs:
  - compliance
---

# Skill: Legal & Open-Source Compliance Auditor

Use this skill to audit README files, UI notices, SECURITY.md, or promotional copy.

## Inspection checklist

1. **No absolute GDPR claims:** Avoid “GDPR-compliant” / “DSGVO-sicher” / “certified”. Clarify **operator responsibility**.
2. **Operator responsibility notice:** Docs state technical guardrails ≠ automatic legal compliance.
3. **License & copyright:** Preserve license/copyright notices.

## Output format

Write the **user-facing audit report in German**. Keep file paths and code identifiers unchanged. Use severity labels `Kritisch` / `Hoch` / `Mittel` / `Niedrig` / `Hinweis`.

List flaws with file paths, lines, severity, and recommended fixes.

## GitHub filing (recurring cycle)

When filing findings for the recurring cycle ([#54](https://github.com/AK2083/JudoSphere/issues/54), runbook `docs/recurring-audit-cycle.md`):

- Open **exactly one** GitHub **Bug** for this skill if there are findings (never one Bug per finding).
- Put **all** findings in that Bug body as numbered sections (`### 1. …`, `### 2. …`, …).
- Bug **title and body must be English**. Severity in the Bug: `Critical` / `High` / `Medium` / `Low` / `Note`.
- Title shape: `Bug: audit-legal-disclaimers — cycle findings <YYYY-MM-DD>`.
- Relate the Bug to **#54**. Do not relate Tasks to Bugs unless asked.
- If there are no findings, do not open a Bug; say “no findings” in the cycle summary / chat report.
