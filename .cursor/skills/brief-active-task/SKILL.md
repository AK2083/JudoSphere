---
name: brief-active-task
description: >-
  After Feature Tasks are created, write a top-down knowledge briefing that
  places the Feature in product context and explains the ordered Tasks. Use when
  Tasks were just created or when orientation before coding is required.
---

# Skill: Brief Feature after Task creation

## Hook vs skill

| Layer                                                    | Responsibility                                                      |
| -------------------------------------------------------- | ------------------------------------------------------------------- |
| **`engine.py mark-feature-in-progress` / `orient-task`** | _When_ + raw **facts** (Feature/Task bodies, roadmap markers)       |
| **This skill**                                           | _How_: turn facts + **repo investigation** into a teaching briefing |

## When to run

- **Immediately after Task creation** (same turn as skill `create-feature-tasks`), before any product code
- When the user asks to re-orient on the Feature (`engine.py orient-task`)
- **Not** required again at `start-task` — that briefing already happened at creation

## Composition rule (mandatory)

Write **top-down**: start wide, then get more detailed each section.  
Goal: someone new to the Feature should understand _the system_ and _the build steps_, not a process checklist.

### User-visible structure

Write the entire briefing **in German**. Do not mix German section chrome with English teaching prose.  
Code paths, table/column names, status enums (`known` / `in_progress`), and Planning **Persona** option names stay in their canonical English form when cited.

Write **prose**, not bullet dumps. Short sentences. Everyday words. One idea per sentence.  
Same tone from Summary through section 5 — no telegraphic lists.  
**Summary stays compact.** Put the real teaching depth in sections 1–5. Prefer plain explanation over buzzwords everywhere.

Use German section headings in the user-visible reply (for example: **Zusammenfassung**, **Problem**, **Ergebnis**, **Build-Schritte**, **Ausgangspunkt**, **Fertig wenn**). Keep the numbered teaching order 0–5 below; the English labels in this skill are authoring guidance only.

0. **Summary** (program + Feature — short orientation only)  
   Two **compact** prose blocks, then name the next step. Orient; do not teach the whole Feature here:
   - **Program:** 2–3 sentences on where this Feature sits in the broader JudoSphere direction / current milestone. Use Feature Dependencies/Notes and linked work when present; do not invent a fake roadmap.
   - **Feature:** 2–3 sentences on what this Feature itself is for and what it delivers. Name the injected **Persona** (or `(unset)` / maintainer/workflow work with no competition-day role). Avoid restating the Feature title as if it were an explanation.
   - End with one sentence: which Task is first/open and that implementation starts only when the user asks.

1. **Product / problem**  
   Explain the pain thoroughly in plain language. Who hurts today, which Persona cares, why local/offline matters, and what goes wrong without this Feature.  
   Aim for a short **paragraph** (about 4–6 sentences), not a two-line stub. Tie pain to host vs LAN-client when Persona is Tournament director / Scoring judge / List keeper.

2. **What the Feature delivers when finished**  
   Describe the finished capability as if walking a teammate through it. What exists after ship, who benefits, what is still later work (upload fold, UI, GitHub, …).  
   Aim for a fuller paragraph (about 5–8 sentences). Avoid checkbox wording and stacked nouns without a plain gloss.

3. **How we build it (ordered steps)**  
   A **fuller paragraph per Task** (about 3–5 sentences each), in order.  
   For every step: what we add, why it matters, and what that enables next. Mark which step is first/next.  
   You may number the steps, but each number needs full sentences — not title-only lines.

4. **Starting point, simply**  
   After a quick repo look, write three **explanatory** mini-paragraphs (a few sentences each):
   - what is already there (and how it relates)
   - what the first open Task will add
   - what later Tasks still own (name the numbers)  
     Paths/table names are fine inside the sentences.

5. **Done when**  
   4–6 full sentences describing concrete checks you could do yourself once the Feature is complete  
   (e.g. start the app, open the DB, try anon vs service-role access, read the docs).  
   No bare “migration OK” stubs.

## Anti-patterns

- Bloated Summary that repeats what sections 1–5 will teach
- Thin sections 1–5: Task titles only, or one slogan sentence where a real explanation belongs
- Long compound sentences; stacked nouns (“occurrence/cooldown gate state”) without a plain gloss
- Buzzword sections or labels: “in scope / out of scope”, “definition of done”, “likely touchpoints”, “FSD/VSA”, “cross-cutting”, “intake”, “front door” used without a plain-language gloss
- Pasting the engine facts block or full issue markdown verbatim
- Briefing that could apply to any Feature by swapping the number
- Starting with file paths before the reader knows why the Feature exists
- Repeating the Feature title as if it were an explanation
- Deferring this briefing until `start-task` / implementation begins
- English or mixed DE/EN briefing prose (German only; English identifiers only when citing code / enums / Persona names)

## Procedure

1. Read facts from `mark-feature-in-progress` / `orient-task` (do not show raw facts to the user). Note the **Persona** line in Identifiers.
2. Inspect the relevant code (host slice, migrations, `@shared/api`, prior Features’ work if any).
3. Write the Summary + sections 1–5 above in the **user-visible reply**, with Persona visible in Summary / problem / done-when when it affects the build.
4. Stop — do **not** call `start-task` or implement product code until the user asks.

## Guardrails

- Briefing belongs to Task **creation**, not to starting implementation
- Briefing language is **German** (see Language note under User-visible structure)
- No product-domain invention that contradicts the Feature text or Persona — if unsure, say what you verified in-repo
- Follow rule `persona-decisions` (and `project-overview.md`) for host vs LAN-client framing
- Keep the **Summary short**; invest the teaching effort in **sections 1–5**
- Readable in a few minutes — **plain explanation beats slogans and buzzwords**
