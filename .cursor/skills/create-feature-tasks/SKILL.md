---
name: create-feature-tasks
description: >-
  Creates ordered GitHub Task sub-issues for a Feature issue (user stories +
  acceptance criteria) before implementation, then writes the top-down Feature
  briefing in the same turn. Use when a Feature has no Tasks yet, when the
  Feature/Task workflow hook says to create tasks first, or when the user asks
  to break a Feature into Tasks.
modeSlugs:
  - architect
  - code
---

# Skill: Create Feature Tasks

Use this skill to turn a GitHub **Feature** into ordered **Task** sub-issues.

## Hook vs skill

| Layer                                | Responsibility                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| **Hooks** (`.workflow/feature-task`) | Remind/enforce _when_: Tasks must exist before implementation; one Task at a time; review before commit; mark Done after commit |
| **This skill**                       | Teach _how_: draft and create good Task issues from the Feature                                                                 |

Do not put long drafting instructions into hooks. Hooks stay short and generic; this skill owns the creation procedure.

## When to run

- User asks to implement a Feature that has **no** Task sub-issues
- Workflow context says: create Tasks first (`create-feature-tasks`)
- User explicitly asks to create / break down Tasks for a Feature

## Inputs

- **Preferred:** current git branch `feature/<issueNumber>-<short-description>` (Feature id parsed from the branch)
- Feature issue number or URL (fallback if not on a Feature branch yet)
- Feature body (user story, acceptance criteria, roadmap / dependencies)
- Repo workflow config: `.workflow/feature-task/config.json`

### Branch (required for Feature work)

Before creating Tasks / implementing, ensure the branch matches config `branchPattern` (default):

`feature/<issueNumber>-<short-description>`

Example: `feature/7-app-shell-navigation`

```bash
git switch -c feature/7-app-shell-navigation
python3 .workflow/feature-task/engine.py from-branch
```

Hooks and this skill use that number as the Feature parent id.

## Required GitHub fields (every Task)

Read defaults from `.workflow/feature-task/config.json` (see `config.example.json` for field comments):

| Field        | Requirement                                                                                                                                                                                                                                                                               |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Parent**   | Must be the Feature issue (`parentIssueId` / sub-issue of the Feature)                                                                                                                                                                                                                    |
| **Type**     | `issueTypeTask` from config (default **Task**)                                                                                                                                                                                                                                            |
| **Assignee** | `defaultAssignee` from config, or authenticated `gh api user` login if null                                                                                                                                                                                                               |
| **Project**  | If `projectTitle` is set (this repo: **JudoSphere Planning**), add the issue to **that board only**. After Tasks exist, prime the **Feature** with `engine.py prime-feature-fields` (Persona multi-select via `--persona`; Tasks inherit unless overridden). Roadmap only for Feature/Bug |
| **Title**    | `Task: …` — **English** summary after the prefix                                                                                                                                                                                                                                          |
| **Body**     | Short **User Story** + **Acceptance Criteria** checklist — **English** prose                                                                                                                                                                                                              |
| **Language** | **English** for title (after `Task:`), User Story, Acceptance Criteria, and Notes. Do not draft German Task bodies or mix DE/EN in the same issue. Cite code paths, status enums (`known` / `in_progress`), and Persona option names in their canonical English form when needed          |

Also copy milestone/labels from the Feature when present.

### Project scope note

**Roadmap** (`roadmapProjectTitles`, default **JudoSphere Roadmap 2027**) may only keep issue types in `roadmapAllowedIssueTypes` (**Feature** and **Bug**). Task, Spike, Workflow, Refactor, and any other template/type must not remain there. Tasks belong on `projectTitle` (**JudoSphere Planning**). Same rule applies to **every** agent-created issue (not only Tasks) — see rule `github-issue-projects`.

GitHub often auto-adds issues to Roadmap. **Do not** hand-roll `deleteProjectV2Item` — after each issue is created, run the engine helper (adds Planning + strips Roadmap when the type is not Feature/Bug):

```bash
python3 .workflow/feature-task/engine.py ensure-task-projects <taskNumber>
# or batch:
python3 .workflow/feature-task/engine.py ensure-task-projects 128 129 130
```

Status updates (`start-task` / Done) call the same helper. Adding to Projects V2 needs `gh` scopes `read:project` and `project`. If that fails, tell the user to run:

```bash
gh auth refresh -s read:project,project
```

Then retry `ensure-task-projects` for the created Tasks. Do not skip parent/type/assignee while waiting on project scopes.

## Status timing (mandatory)

| Moment                       | Project Status                                                            |
| ---------------------------- | ------------------------------------------------------------------------- |
| **After Tasks are created**  | Set the **Feature** to **In progress**. Leave every new **Task** as Todo. |
| **When implementing a Task** | Only then set that **Task** to **In progress** (`engine.py start-task`).  |
| **This skill**               | Must **not** call `start-task` / must **not** mark any Task In progress.  |

Wrong: first Task → In progress while Feature stays Todo.  
Right: Feature → In progress on Task creation; Task → In progress only when coding that Task starts.

## Procedure

1. Read config: `.workflow/feature-task/config.json`.
2. Resolve Feature id from the current branch (`engine.py from-branch`). If missing, create/switch to `feature/<n>-…` first, then continue.
3. Read the Feature issue (`gh issue view <n> --json title,body,issueType,url,milestone,labels,assignees`).
4. Confirm type is Feature (or treat as Feature if the user said so).
5. List existing sub-issues. If Task children already cover the work, **stop** and report them — do not duplicate. Still fix missing assignee/project/parent if the user asked to repair metadata.
6. Derive an ordered Task list from the Feature:
   - Prefer an explicit numbered roadmap in the Feature body
   - Else split acceptance criteria into small, implementable Tasks
   - Read Planning **Persona** (or Feature body audience). Surface Persona in each Task’s acceptance criteria when role/surface matters (host vs LAN client). Maintainer/operator Features → Persona **Maintainer**. Only leave unset when no audience is stated.
   - Draft titles and bodies in **English** (match Feature acceptance intent; keep code identifiers and Persona option names in their canonical English form).
7. Create each Task via GraphQL `createIssue` (or equivalent) with **all** required fields above:
   - `issueTypeId` for Task
   - `parentIssueId` = Feature node id (from the branch)
   - `assigneeIds` = configured default assignee
   - Immediately run `python3 .workflow/feature-task/engine.py ensure-task-projects <n>` (Planning membership; strips Roadmap unless type is Feature/Bug). Do **not** add Roadmap yourself.
8. Order = ascending issue number = build order (create in intended sequence).
9. Verify each created issue: parent = Feature, type = Task, assignee set, on `projectTitle` only (not on Roadmap). New Tasks must remain **Todo** (not In progress).
10. Set the **Feature** to In progress and bind workflow state **without** starting a Task, then **prime Planning (+ Roadmap) fields** on the parent Feature:

```bash
python3 .workflow/feature-task/engine.py mark-feature-in-progress
python3 .workflow/feature-task/engine.py prime-feature-fields <featureNumber> \
  --size S --estimate 3 --severity Medium \
  [--persona "Maintainer"] [--persona "Tournament director"]  # match Feature audience; multi OK
python3 .workflow/feature-task/engine.py from-branch
```

### Prime-field rules (agent judgment + engine)

| Field                  | Who       | Rule                                                                                                                                                                                                  |
| ---------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Priority**           | —         | Leave **empty** (engine never writes it)                                                                                                                                                              |
| **Size**               | Agent     | `XS`–`XL` from Task count / AI-paced effort (`--size`; if omitted and `--estimate` set, engine suggests)                                                                                              |
| **Estimate**           | Agent     | Hours (`--estimate`), **lean Cursor pacing** — about **half** a cautious AI-assisted guess (typical Feature often `2`–`4`, not `6`–`8`)                                                               |
| **Severity**           | Agent     | `Low` / `Medium` / `High` / `Critical` for the Feature itself                                                                                                                                         |
| **Persona**            | Agent     | Role(s) the Feature serves (`--persona`, repeatable). Use **Maintainer** for operator/cloud/ops Features; competition-day names for hall roles. Multi-select OK; omit only when no audience is stated |
| **Iteration**          | Engine    | Current Planning iteration                                                                                                                                                                            |
| **Start date**         | Engine    | Today (config timezone, default `Europe/Berlin`)                                                                                                                                                      |
| **Target date**        | Engine    | From estimate: work stops at **22:00**; weekends **optional** (`includeWeekends` / `--include-weekends`)                                                                                              |
| **Team** (Roadmap)     | Engine    | `Strawhead Pirates` (config `primeFeatureFields.teamName`)                                                                                                                                            |
| **Quarter** (Roadmap)  | Engine    | Current Roadmap quarter                                                                                                                                                                               |
| **Roadmap membership** | Unchanged | Only **Feature** and **Bug** stay on Roadmap                                                                                                                                                          |

Do **not** run `start-task` or mark any Task In progress here. Prefer not to rely on `next-context` for Status flips — context listing must not start a Task.

11. **Same turn, mandatory:** follow skill `brief-active-task`. Write the top-down Feature briefing in the user-visible reply **in German**: **compact Summary**, then **more thorough** sections (problem → outcome → build steps → starting point → done-when) in plain language — no buzzwords. Use facts from `mark-feature-in-progress` / `orient-task` (including **Persona**) plus a quick repo look. Do **not** defer this briefing until implementation starts.
12. Tell the user **in German** which Tasks were created, that the **Feature** is In progress, that the briefing above is the orientation for this Feature, and that implementation of the **first open** Task (via `start-task`) starts only after they ask.

## Guardrails

- Feature work runs on `feature/<issueNumber>-<slug>` so the Feature id is unambiguous
- Tasks **belong to the Feature** (parent/sub-issue) — never create orphan Tasks for this workflow
- Generic drafting only — no product-domain hardcoding in titles beyond the Feature text, Persona vocabulary, and config defaults
- **English** for Task titles/bodies — no DE/EN mix on those surfaces; creation-turn briefing stays **German** (skill `brief-active-task`)
- Consult rule `persona-decisions` when splitting Tasks by host vs LAN client
- One Feature at a time
- Do not start coding the Feature until Tasks exist (unless the user explicitly waives that)
- The knowledge briefing is part of Task **creation**, not of `start-task`
- Do not mark Tasks In progress or Done here — In progress happens on `start-task` when implementation begins; Done happens after commit via the workflow hooks
