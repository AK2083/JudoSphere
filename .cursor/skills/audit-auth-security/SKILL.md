---
name: audit-auth-security
description: >-
  Audits auth, session, and migration files for plain-text token leaks, missing
  Tauri host session guards, and role mutation vulnerabilities.
modeSlugs:
  - debug
  - ask
  - security
---

# Skill: Auth & Security Auditor

Use this skill to audit authorization, authentication, and database code under `**/auth/**`, `**/sessions/**`, `**/migrations/**`, and `src-tauri/**`.

## Inspection checklist

1. **Plain-text token check:** Tokens must be stored as hashes; never log plaintext tokens.
2. **Host authorization check:** Every privileged Tauri command verifies active session and required permission before executing logic.
3. **Role protection:** Endpoints/SQL modifying system roles/permissions are protected.
4. **Access request states:** Enforce `pending | approved | rejected | expired`.
5. **No Vue-only auth:** Frontend must not be the sole authorization boundary.

## Output format

Write the **user-facing audit report in German**. Keep file paths and code identifiers unchanged. Use severity labels `Kritisch` / `Hoch` / `Mittel` / `Niedrig` / `Hinweis`.

List flaws with file paths, lines, severity, and recommended fixes.

## GitHub filing (recurring cycle)

When filing findings for the recurring cycle ([#54](https://github.com/AK2083/JudoSphere/issues/54), runbook `docs/recurring-audit-cycle.md`):

- Open **exactly one** GitHub **Bug** for this skill if there are findings (never one Bug per finding).
- Put **all** findings in that Bug body as numbered sections (`### 1. …`, `### 2. …`, …).
- Bug **title and body must be English**. Severity in the Bug: `Critical` / `High` / `Medium` / `Low` / `Note`.
- Title shape: `Bug: audit-auth-security — cycle findings <YYYY-MM-DD>`.
- Relate the Bug to **#54**. Do not relate Tasks to Bugs unless asked.
- If there are no findings, do not open a Bug; say “no findings” in the cycle summary / chat report.
