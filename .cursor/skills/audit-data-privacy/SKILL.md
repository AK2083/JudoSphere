---
name: audit-data-privacy
description: >-
  Audits code for data minimization, PII logging leaks, real personal data in
  tests/mocks, and minor protection.
modeSlugs:
  - compliance
---

# Skill: Data Privacy & GDPR Auditor

Use this skill in Compliance Mode to inspect features processing user or tournament data.

## Inspection checklist

1. **Data minimization:** Collect/store/export only required personal fields.
2. **PII in logs:** Strip names, emails, birthdates, phones from logs/debug output.
3. **No real personal data:** Tests, Storybook, seeds, screenshots use fictional mocks only.
4. **Minor/children protection:** Extra isolation and strict permission checks at the trusted Tauri host / database layer.

## Output format

Write the **user-facing audit report in German**. Keep file paths and code identifiers unchanged. Use severity labels `Kritisch` / `Hoch` / `Mittel` / `Niedrig` / `Hinweis`.

List flaws with file paths, lines, severity, and recommended fixes.

## GitHub filing (recurring cycle)

When filing findings for the recurring cycle ([#54](https://github.com/AK2083/JudoSphere/issues/54), runbook `docs/recurring-audit-cycle.md`):

- Open **exactly one** GitHub **Bug** for this skill if there are findings (never one Bug per finding).
- Put **all** findings in that Bug body as numbered sections (`### 1. …`, `### 2. …`, …).
- Bug **title and body must be English**. Severity in the Bug: `Critical` / `High` / `Medium` / `Low` / `Note`.
- Title shape: `Bug: audit-data-privacy — cycle findings <YYYY-MM-DD>`.
- Relate the Bug to **#54**. Do not relate Tasks to Bugs unless asked.
- If there are no findings, do not open a Bug; say “no findings” in the cycle summary / chat report.
