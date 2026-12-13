---
name: audit-ui-accessibility
description: >-
  Audits Vue components for WCAG/a11y standards, ARIA attributes, keyboard
  navigation, and responsive Tailwind layouts.
modeSlugs:
  - code
  - ask
---

# Skill: UI Accessibility & Responsive Auditor

Use this skill when developing or reviewing Vue 3 components under `src/**/*.vue`.

## Inspection checklist

1. **Accessibility (a11y):**
   - Form inputs have `<label>`, `aria-label`, or `aria-labelledby`.
   - Decorative icons: `aria-hidden="true"`; icon-only buttons: translated `aria-label`.
   - Dynamic status/error messages: `role="alert"` or `aria-live="polite"`.
   - Keyboard focusable interactive elements with visible focus states.

2. **Template cleanliness:**
   - Zero business logic in templates; bind state/events from composables.

3. **Responsive Tailwind:**
   - Use responsive utilities (`sm:`, `md:`, `lg:`) and `@shared/ui` primitives.
   - No Vuetify grid/`useDisplay()` assumptions.

## Output format

Write the **user-facing audit report in German**. Keep file paths and code identifiers unchanged. Use severity labels `Kritisch` / `Hoch` / `Mittel` / `Niedrig` / `Hinweis`.

List flaws with file paths, lines, severity, and recommended fixes.

## GitHub filing (recurring cycle)

When filing findings for the recurring cycle ([#54](https://github.com/AK2083/JudoSphere/issues/54), runbook `docs/recurring-audit-cycle.md`):

- Open **exactly one** GitHub **Bug** for this skill if there are findings (never one Bug per finding).
- Put **all** findings in that Bug body as numbered sections (`### 1. …`, `### 2. …`, …).
- Bug **title and body must be English**. Severity in the Bug: `Critical` / `High` / `Medium` / `Low` / `Note`.
- Title shape: `Bug: audit-ui-accessibility — cycle findings <YYYY-MM-DD>`.
- Relate the Bug to **#54**. Do not relate Tasks to Bugs unless asked.
- If there are no findings, do not open a Bug; say “no findings” in the cycle summary / chat report.
