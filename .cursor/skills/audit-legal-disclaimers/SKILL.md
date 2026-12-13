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
