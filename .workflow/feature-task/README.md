# Feature → Task workflow (generic)

Reusable agent/git workflow for GitHub **Feature** issues with ordered **Task** sub-issues.

## Policy (generic)

0. Feature work uses branch **`feature/<issueNumber>-<short-description>`**; Feature id for Task creation comes from the branch.
1. If the Feature has no Task sub-issues yet, **create them first** (skill `create-feature-tasks`). Creating Tasks sets the **Feature** project **Status → In progress**; new Tasks stay Todo. Task titles/bodies are drafted in **English**.
2. **In the same turn as Task creation**, write a **top-down knowledge briefing in German** (skill `brief-active-task`; facts from `mark-feature-in-progress` / `orient-task`) — **compact Summary**, then **more thorough** sections for problem, outcome, build steps, repo starting point, and done-when. Do **not** defer this to implementation start. Do not mix German framing with English teaching prose.
3. Work Tasks in ascending issue-number order (one at a time). **Only when implementation of a Task begins**, set that Task **Status → In progress** (`engine.py start-task`). Context / `from-branch` must not flip Task status. No second mandatory briefing at `start-task`.
4. Before review, touched modules must have **100%** unit coverage (statements/branches/functions/lines).
5. Do not commit alone — stop for human review.
6. After an approved/successful commit, mark that Task done (project **Status → Done**, then close).
7. Start the next Task only when asked (then `start-task`).

### Hook vs skill

| Layer                                            | Role                                                                                                                  |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| **Hooks** (`integrations/`, `engine.py` context) | Short, generic _when_: remind to create Tasks if missing; queue orientation at Task creation; gate commits; mark Done |
| **Skill** `.cursor/skills/create-feature-tasks`  | _How_: read Feature, draft User Stories, create Task sub-issues, then require the briefing                            |
| **Skill** `.cursor/skills/brief-active-task`     | _How_: brief the Feature and its ordered Tasks for a newcomer                                                         |

Cursor `beforeSubmitPrompt` can only continue/deny (no context injection) — it binds the Feature and flags a one-shot inject. The same Task-creation guidance is then injected on Cursor **sessionStart** / **postToolUse**, plus the always-on rule.

## Layout

| Path                  | Role                                                             |
| --------------------- | ---------------------------------------------------------------- |
| `engine.py`           | Shared logic (Cursor hooks + Husky `mark-done`)                  |
| `personas.json`       | **SSOT** for Persona options (competition-day + Maintainer)      |
| `sync_personas.py`    | Render derived docs + sync Persona options to Planning/Roadmap   |
| `config.json`         | Repo policy (assignee/project defaults; no Feature/Task numbers) |
| `config.example.json` | Template + English `_comments` per field                         |
| `state.json`          | **Runtime** active Feature/Task (gitignored; feature-specific)   |
| `extensions/`         | Future feature-specific adapters                                 |
| `integrations/`       | Thin Cursor (+ optional future) entrypoints; Husky calls engine  |

## Setup

```bash
git switch -c feature/7-app-shell-navigation
python3 .workflow/feature-task/engine.py from-branch
python3 .workflow/feature-task/engine.py next-context
# after creating Tasks (queues briefing facts; skill writes the prose):
# python3 .workflow/feature-task/engine.py mark-feature-in-progress
# optional reprint of the pedagogical briefing:
# python3 .workflow/feature-task/engine.py orient-task
# when starting implementation of the next Task:
# python3 .workflow/feature-task/engine.py start-task
# fallback if needed:
# python3 .workflow/feature-task/engine.py set-feature <feature-issue-number>
```

`ownerRepo` in `config.json` may stay `null` — the engine resolves `owner/name` from `git remote get-url origin`.

Task creation defaults (skill `create-feature-tasks`):

- Parent = Feature (required)
- Type = `issueTypeTask` (Task)
- Assignee = `defaultAssignee` (this repo: `AK2083`)
- Project = `projectTitle` (this repo: `JudoSphere Planning`) — needs `gh auth` scopes `read:project` + `project`
- Roadmap (`roadmapProjectTitles`, default `JudoSphere Roadmap 2027`) only for `roadmapAllowedIssueTypes` (**Feature**, **Bug**). Task / Spike / Workflow / Refactor / other types are stripped
- After each Task create: `python3 .workflow/feature-task/engine.py ensure-task-projects <n>` (Planning membership + Roadmap strip when not Feature/Bug; also runs on Status updates)
- On Task **creation**: Feature project Status → `inProgressStatusName` (`In progress`); Tasks stay Todo
- On Task **start** (`start-task`): that Task project Status → `inProgressStatusName` (`In progress`)
- On Task done: project Status → `doneStatusName` (`Done`), then close unless configured otherwise

Optional: set `inProgressStatusId` / `doneStatusId` when GitHub issue planning statuses are available.

## Persona field (Planning + Roadmap)

Competition-day **Persona** is a GitHub Projects **multi-select** on **JudoSphere Planning** (delivery) and **JudoSphere Roadmap 2027** (quarterly view). Config key: `projectPersonaFieldName` (default `Persona`). Option **names are fixed English labels** for Cursor — do not rename them lightly.

**SSOT:** edit [`personas.json`](personas.json), then:

```bash
python3 .workflow/feature-task/sync_personas.py render   # rules / README / Feature template
python3 .workflow/feature-task/sync_personas.py sync     # Planning + Roadmap field options
python3 .workflow/feature-task/sync_personas.py check    # verify docs (+ GitHub) match SSOT
```

### When to set

| Item                                   | Rule                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Feature**                            | Set Persona when the Feature enters Planning (one or more roles). Match the “As a …” audience where possible. |
| **Task**                               | Inherit the parent Feature’s Persona. Override only when the Task intentionally targets another surface/role. |
| **Bug**                                | Same vocabulary on Roadmap/Planning when the bug is role-specific; otherwise leave unset.                     |
| **Task / Spike / Workflow / Refactor** | Stay on Planning when needed; **not** on Roadmap (`roadmapAllowedIssueTypes` = Feature + Bug only).           |

### Fields table — JudoSphere Planning

| Field                    | Type             | Purpose                                                          |
| ------------------------ | ---------------- | ---------------------------------------------------------------- |
| Status                   | single-select    | Todo / In progress / Done                                        |
| Priority                 | single-select    | P0–P2 — **leave empty** when priming after Task creation         |
| Size                     | single-select    | XS–XL — agent sets on Feature prime                              |
| Estimate                 | number           | Hours — lean Cursor pacing (~½ prior AI guess)                   |
| Severity                 | single-select    | Low / Medium / High / Critical — agent sets on Feature           |
| **Persona**              | **multi-select** | Competition-day role(s) for Cursor UX / host-vs-client decisions |
| Iteration                | iteration        | Sprint / cycle — engine sets **current** iteration on prime      |
| Start date / Target date | date             | Engine: Start = today; Target from estimate (work ends 22:00)    |

### Fields table — JudoSphere Roadmap 2027

| Field                    | Type             | Purpose                                            |
| ------------------------ | ---------------- | -------------------------------------------------- |
| Status                   | single-select    | Todo / In progress / Done                          |
| Team                     | single-select    | Default **Strawhead Pirates** on Feature/Bug prime |
| Quarter                  | iteration        | Engine sets **current** quarter on prime           |
| **Persona**              | **multi-select** | Same fixed options as Planning (mirrored)          |
| Start date / Target date | date             | Same Start / Target as Planning when primed        |

### Priming after Task creation

When Tasks for a Feature are created, run:

```bash
python3 .workflow/feature-task/engine.py prime-feature-fields <featureNumber> \
  --size S --estimate 3 --severity Medium \
  [--persona "Maintainer"]   # or competition-day role(s); multi-select OK
```

Config block: `primeFeatureFields` (`teamName`, `workdayStartHour` / `workdayEndHour`, `includeWeekends`, `timezone`). **Roadmap** still only keeps **Feature** and **Bug**.

### Persona options (fixed names)

<!-- personas:generated:start -->

| Option              | Role (summary)                            |
| ------------------- | ----------------------------------------- |
| Maintainer          | Product/ops owner outside competition day |
| Tournament director | Runs competition day on the host          |
| Registration desk   | Athlete check-in and entries              |
| Weigh-in staff      | Official weigh-in                         |
| Scoring judge       | Scores matches (LAN / browser client)     |
| List keeper         | Bout lists and score sheets               |
| Coach               | Coaches athletes at the event             |
| Setup crew          | Mats, tables, venue setup/teardown        |
| Catering            | Food and drinks for the event             |
| Competitor          | Athlete competing                         |
| Spectator           | Audience (not an operational role)        |

_Generated from `personas.json`. Run `python3 .workflow/feature-task/sync_personas.py render` after edits._
<!-- personas:generated:end -->

Agents: `next-context` / orientation inject include **Persona** next to Feature/Task ids (Task override when set; `(unset)` when missing). Read Persona before UX, permission, host-vs-client, or copy decisions.

## Agent wiring

Supported path: **Cursor hooks + Husky `mark-done`**.

- Cursor: `.cursor/hooks.json` → `integrations/cursor/*` → `engine.py cursor <mode>`
- Git: `.husky/post-commit` → `engine.py mark-done`
- Rule: `.cursor/rules/feature-task-workflow.md`
- Skill: `.cursor/skills/create-feature-tasks/SKILL.md`
