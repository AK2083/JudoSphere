#!/usr/bin/env python3
"""Generic Feature → Task workflow engine for agent hooks and git hooks.

Product-/feature-specific “where am I?” state lives in a gitignored state file
(see config.stateFile). Hooks stay policy-only and reusable across repos.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

WORKFLOW_ROOT = Path(__file__).resolve().parent
REPO_ROOT = WORKFLOW_ROOT.parents[1]
CONFIG_PATH = WORKFLOW_ROOT / "config.json"

WORKFLOW_CONTEXT = """## Feature / Task workflow (mandatory)

Work Features on a git branch named **`feature/<issueNumber>-<short-description>`**
(example: `feature/7-app-shell-navigation`). The Feature issue id for Task creation and
implementation comes **from that branch** (hooks/skills parse it). Do not invent a different
branch shape for Feature work.

When implementing that Feature:

0. **Ensure Tasks exist** for the Feature id from the branch (GitHub Task sub-issues in build order). If none exist yet, **create them first** before writing product code — follow the project skill `create-feature-tasks` (hook = when/why; skill = how). Creating Tasks sets the **Feature** project Status to **In progress**, then primes Planning/Roadmap fields via `engine.py prime-feature-fields` (Priority empty; Size/Estimate/Severity/Persona from agent; Iteration/dates/Team/Quarter from engine); do **not** set any Task to In progress yet.
1. **Immediately after Tasks are created** (same turn): follow skill `brief-active-task`. Write a **top-down knowledge briefing** in the user-visible reply: **compact Summary**, then **more thorough** sections (problem → outcome → build steps → repo starting point → done-when) in plain language — no buzzword checklists. Do **not** wait until implementation starts; do **not** call `start-task` here.
2. Load the Feature and its Task sub-issues (order = ascending issue number).
3. Work on **exactly one** Task at a time: the first open / not-done Task. **Only when you begin implementing that Task**, set its project Status to **In progress** (`engine.py start-task`). Creating Tasks or loading context must not mark a Task In progress. No mandatory briefing at `start-task` — that already happened at Task creation.
4. Before review, unit coverage on every source file touched by the Task must be **100%** (statements/branches/functions/lines); fix gaps before stopping.
5. **Do not create a git commit on your own.** Stop and ask the user to review the diff.
6. Only after the user has reviewed and explicitly asks to commit, create the commit (include `Refs #<task>` in the message).
7. After that commit succeeds, the Task is marked **Done** automatically (hooks / post-commit). Then continue with the next open Task only when the user asks (and only then `start-task` for that next Task).

Runtime state (active Feature/Task) is local and feature-specific — not part of the shared hook policy.
"""


def read_json(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}


def write_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def load_config() -> dict[str, Any]:
    cfg = {
        "ownerRepo": None,
        "issueTypeFeature": "Feature",
        "issueTypeTask": "Task",
        "taskTitlePrefix": "Task:",
        "defaultAssignee": None,
        "projectTitle": None,
        "projectPersonaFieldName": "Persona",
        "roadmapProjectTitles": ["JudoSphere Roadmap 2027"],
        "roadmapAllowedIssueTypes": ["Feature", "Bug"],
        "projectStatusFieldName": "Status",
        "inProgressStatusName": "In progress",
        "doneStatusName": "Done",
        "branchPattern": r"^feature/(?P<number>\d+)-(?P<slug>[a-z0-9]+(?:-[a-z0-9]+)*)$",
        "inProgressStatusId": None,
        "doneStatusId": None,
        "closeTaskOnDone": True,
        "requireCommitApproval": True,
        "stateFile": ".workflow/feature-task/state.json",
        "logFile": ".workflow/feature-task/workflow.log",
        "primeFeatureFields": {
            "enabled": True,
            "teamName": "Strawhead Pirates",
            "workdayStartHour": 9,
            "workdayEndHour": 22,
            "includeWeekends": False,
            "timezone": "Europe/Berlin",
            "leavePriorityEmpty": True,
        },
    }
    raw = read_json(CONFIG_PATH)
    # Ignore documentation-only keys from config.example.json (e.g. "_comments").
    cleaned = {
        key: value
        for key, value in raw.items()
        if not str(key).startswith("_") and not str(key).startswith("//")
    }
    cfg.update(cleaned)
    return cfg


def state_path(cfg: dict[str, Any] | None = None) -> Path:
    cfg = cfg or load_config()
    raw = str(cfg.get("stateFile") or ".workflow/feature-task/state.json")
    path = Path(raw)
    return path if path.is_absolute() else REPO_ROOT / path


def log_path(cfg: dict[str, Any] | None = None) -> Path:
    cfg = cfg or load_config()
    raw = str(cfg.get("logFile") or ".workflow/feature-task/workflow.log")
    path = Path(raw)
    return path if path.is_absolute() else REPO_ROOT / path


def log(message: str) -> None:
    try:
        path = log_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        with path.open("a", encoding="utf-8") as handle:
            handle.write(f"{stamp} {message}\n")
    except OSError:
        pass


def load_state() -> dict[str, Any]:
    return read_json(state_path())


def _coerce_issue_number(value: Any) -> int | None:
    if isinstance(value, int):
        return value
    if isinstance(value, str) and value.isdigit():
        return int(value)
    return None


def save_state(data: dict[str, Any]) -> None:
    payload = dict(data)
    payload["updatedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    write_json(state_path(), payload)


def emit(obj: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(obj))
    sys.stdout.flush()


def read_stdin_json() -> dict[str, Any]:
    raw = sys.stdin.read()
    if not raw.strip():
        return {}
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


def run_git(args: list[str], timeout: int = 30) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", *args],
        cwd=str(REPO_ROOT),
        text=True,
        capture_output=True,
        timeout=timeout,
        check=False,
    )


def run_gh(args: list[str], timeout: int = 30) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["gh", *args],
        cwd=str(REPO_ROOT),
        text=True,
        capture_output=True,
        timeout=timeout,
        check=False,
    )


def parse_owner_repo_from_remote(url: str) -> str | None:
    url = url.strip()
    if not url:
        return None
    if url.startswith("git@"):
        # git@host:owner/repo.git
        match = re.match(r"git@[^:]+:([^/]+)/([^/]+?)(?:\.git)?$", url)
        if match:
            return f"{match.group(1)}/{match.group(2)}"
    parsed = urlparse(url)
    if parsed.netloc and parsed.path:
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) >= 2:
            owner, name = parts[0], parts[1]
            if name.endswith(".git"):
                name = name[:-4]
            return f"{owner}/{name}"
    return None


def owner_repo(cfg: dict[str, Any] | None = None) -> str:
    cfg = cfg or load_config()
    env = os.environ.get("FEATURE_TASK_OWNER_REPO") or os.environ.get("JUDOSPHERE_OWNER_REPO")
    if env:
        return env
    configured = cfg.get("ownerRepo")
    if configured:
        return str(configured)
    remote = run_git(["remote", "get-url", "origin"]).stdout.strip()
    detected = parse_owner_repo_from_remote(remote)
    if detected:
        return detected
    raise RuntimeError(
        "Cannot resolve owner/repo. Set config.ownerRepo, FEATURE_TASK_OWNER_REPO, "
        "or configure git remote origin."
    )


def is_git_commit_command(command: str) -> bool:
    if not command:
        return False
    patterns = (
        r"(^|[;&|]\s*|\n\s*)git\s+commit\b",
        r"(^|[;&|]\s*|\n\s*)git\s+-C\s+\S+\s+commit\b",
    )
    return any(re.search(p, command) for p in patterns)


def extract_issue_numbers(text: str) -> list[int]:
    found = re.findall(r"(?:#|Refs\s+#|closes\s+#|fixes\s+#)(\d+)\b", text, flags=re.I)
    nums: list[int] = []
    for item in found:
        try:
            nums.append(int(item))
        except ValueError:
            continue
    return nums


def is_task_issue(node: dict[str, Any], cfg: dict[str, Any]) -> bool:
    type_name = str((node.get("issueType") or {}).get("name") or "")
    title = str(node.get("title") or "")
    wanted = str(cfg.get("issueTypeTask") or "Task")
    prefix = str(cfg.get("taskTitlePrefix") or "Task:")
    return type_name == wanted or title.startswith(prefix)


def task_is_open(task: dict[str, Any]) -> bool:
    state = str(task.get("state") or "").upper()
    status_name = str(((task.get("status") or {}) or {}).get("name") or "").lower()
    if status_name in {"done", "completed", "closed"}:
        return False
    return state == "OPEN"


def fetch_feature_tasks(feature_number: int) -> list[dict[str, Any]]:
    cfg = load_config()
    query = """
    query($owner:String!, $name:String!, $number:Int!) {
      repository(owner:$owner, name:$name) {
        issue(number:$number) {
          number
          title
          issueType { name }
          subIssues(first:50) {
            nodes {
              number
              title
              state
              issueType { name }
              status { name }
              url
            }
          }
        }
      }
    }
    """
    owner, name = owner_repo(cfg).split("/", 1)
    payload = {
        "query": query,
        "variables": {"owner": owner, "name": name, "number": feature_number},
    }
    proc = subprocess.run(
        ["gh", "api", "graphql", "--input", "-"],
        cwd=str(REPO_ROOT),
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        timeout=45,
        check=False,
    )
    if proc.returncode != 0:
        log(f"fetch_feature_tasks failed: {proc.stderr.strip()}")
        return []
    try:
        data = json.loads(proc.stdout)
    except json.JSONDecodeError:
        return []
    issue = (((data or {}).get("data") or {}).get("repository") or {}).get("issue") or {}
    nodes = ((issue.get("subIssues") or {}).get("nodes")) or []
    tasks = [n for n in nodes if is_task_issue(n, cfg)]
    tasks.sort(key=lambda n: int(n.get("number") or 0))
    return tasks


def next_open_task(feature_number: int) -> dict[str, Any] | None:
    for task in fetch_feature_tasks(feature_number):
        if task_is_open(task):
            return task
    return None


def resolve_active_task_number(commit_message: str | None = None) -> int | None:
    """Resolve Task for mark-done: active state or explicit Refs # only.

    Do **not** fall back to the next open Feature Task — chore/docs commits without
    Refs # must not auto-complete work.
    """
    state = load_state()
    active = state.get("activeTaskIssue")
    if isinstance(active, int):
        return active
    if isinstance(active, str) and active.isdigit():
        return int(active)

    if commit_message:
        refs = extract_issue_numbers(commit_message)
        if refs:
            return refs[0]
    return None


def set_feature_context(feature_number: int) -> dict[str, Any]:
    """Bind runtime state to a Feature without marking any Task In progress."""
    existing = load_state()
    state: dict[str, Any] = {
        "featureIssue": feature_number,
        "allowCommit": bool(existing.get("allowCommit")),
        "activeTaskIssue": None,
        "activeTaskTitle": None,
        "activeTaskUrl": None,
    }
    # Keep a previously started Task bound locally if it still belongs to this Feature
    # and is still open — but never flip project Status here.
    previous_active = _coerce_issue_number(existing.get("activeTaskIssue"))
    if previous_active is not None:
        for task in fetch_feature_tasks(feature_number):
            if int(task.get("number") or 0) == previous_active and task_is_open(task):
                state.update(bind_active_task(task))
                break
    save_state(state)
    return state


def build_next_task_context(feature_number: int | None = None) -> str:
    branch = current_branch()
    # Bind Feature only — do not mark Task In progress just from loading context.
    feature = resolve_feature_number(feature_number, bind=False)
    lines = [WORKFLOW_CONTEXT.strip(), ""]
    lines.append(f"Current branch: `{branch or '(unknown)'}`")
    if branch and parse_feature_from_branch(branch) is None and not branch.startswith(
        ("main", "master", "develop", "release/")
    ):
        lines.append(
            "Branch does **not** match `feature/<issueNumber>-<short-description>`. "
            "For Feature work, create/switch to e.g. `feature/7-app-shell-navigation` "
            "so hooks/skills can read the Feature id."
        )
    if not feature:
        lines.append(
            "No Feature id resolved. Use branch `feature/<issueNumber>-<slug>`, or "
            "`python3 .workflow/feature-task/engine.py set-feature <number>`, or mention "
            "`Feature #<n>` / `feature/<n>-…` in the prompt."
        )
        return "\n".join(lines)

    feature = int(feature)
    lines.append(f"Feature id source: branch/state → **#{feature}**")
    tasks = fetch_feature_tasks(feature)
    open_tasks = [t for t in tasks if task_is_open(t)]
    lines.append(f"Active Feature: #{feature}")
    existing_early = load_state()
    previous_active_early = _coerce_issue_number(existing_early.get("activeTaskIssue"))
    persona_task = previous_active_early
    if persona_task is None and open_tasks:
        persona_task = int(open_tasks[0]["number"])
    persona = resolve_workflow_persona(feature, persona_task)
    lines.append(
        f"Persona: **{persona['label']}** "
        f"(from {persona['source']}; field `{persona_field_name()}`)"
    )
    if not tasks:
        lines.append(
            "No Task sub-issues found for this Feature (or `gh` unavailable). "
            "**Do not start product implementation yet.** "
            "Create ordered Task sub-issues first using skill `create-feature-tasks` "
            "(that sets the **Feature** to In progress), then write the top-down briefing "
            "(`brief-active-task`) in the same turn. Do not mark any Task In progress "
            "until the user asks to implement the first Task."
        )
        return "\n".join(lines)

    lines.append("Task roadmap (ascending number = build order):")
    for task in tasks:
        marker = "OPEN" if task_is_open(task) else "DONE"
        lines.append(f"- #{task.get('number')} [{marker}] {task.get('title')}")

    existing = existing_early
    previous_active = previous_active_early

    if open_tasks:
        nxt = open_tasks[0]
        nxt_number = int(nxt["number"])
        lines.append("")
        lines.append(
            f"**Next Task: #{nxt_number} — {nxt.get('title')}** "
            f"({nxt.get('url')}). When the user asks to implement it, run "
            f"`python3 .workflow/feature-task/engine.py start-task {nxt_number}` "
            f"(sets Task project Status to **{cfg_status_label('inProgress')}**), "
            "then stop after that Task for user review; do not commit alone."
        )
        # Remember which Task is next locally without flipping project Status.
        # If a Task was already started (previous_active), keep that binding.
        if previous_active is not None and any(
            int(t.get("number") or 0) == previous_active for t in open_tasks
        ):
            keep = next(t for t in open_tasks if int(t["number"]) == previous_active)
            bound = bind_active_task(keep)
        else:
            bound = {
                "activeTaskIssue": None,
                "activeTaskTitle": None,
                "activeTaskUrl": None,
            }
        save_state(
            {
                "featureIssue": feature,
                "allowCommit": bool(existing.get("allowCommit")),
                **bound,
            }
        )
    else:
        lines.append("")
        lines.append("All Tasks for this Feature are done.")
        save_state(
            {
                "featureIssue": feature,
                "activeTaskIssue": None,
                "activeTaskTitle": None,
                "activeTaskUrl": None,
                "allowCommit": False,
            }
        )
    return "\n".join(lines)


def fetch_issue_fields(issue_number: int) -> dict[str, Any]:
    """Load title/body/url for orientation briefings."""
    cfg = load_config()
    try:
        repo = owner_repo(cfg)
    except RuntimeError:
        return {}
    proc = run_gh(
        [
            "issue",
            "view",
            str(issue_number),
            "--repo",
            repo,
            "--json",
            "number,title,body,url,state",
        ],
        timeout=45,
    )
    if proc.returncode != 0:
        log(f"fetch_issue_fields failed for #{issue_number}: {proc.stderr.strip()}")
        return {}
    try:
        data = json.loads(proc.stdout)
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


def _section_body(body: str, heading: str) -> str:
    block = re.search(
        rf"(?:##+|###)\s*{re.escape(heading)}\s*\n+(.*?)(?=\n(?:##+|###)\s|\Z)",
        body,
        flags=re.I | re.S,
    )
    return block.group(1).strip() if block else ""


def _extract_checklist(body: str, heading: str) -> list[str]:
    items: list[str] = []
    for line in _section_body(body, heading).splitlines():
        m = re.match(r"\s*-\s*\[[ xX]\]\s*(.+)$", line)
        if m:
            items.append(m.group(1).strip())
    return items


def _plain_user_story(body: str) -> str:
    text = _section_body(body, "User Story")
    if not text:
        return ""
    return re.sub(r"\s+", " ", text).strip()


def build_feature_orientation_briefing(
    feature_number: int,
    *,
    tasks: list[dict[str, Any]] | None = None,
) -> str:
    """Facts + composition brief after Task creation (skill fills prose; no start-task yet)."""
    all_tasks = tasks if tasks is not None else fetch_feature_tasks(feature_number)
    open_tasks = [t for t in all_tasks if task_is_open(t)]
    next_task = open_tasks[0] if open_tasks else None
    next_number = int(next_task.get("number") or 0) if next_task else 0

    feature = fetch_issue_fields(feature_number)
    feature_title = str(feature.get("title") or f"Feature #{feature_number}")
    feature_body = str(feature.get("body") or "")
    feature_url = str(feature.get("url") or "")

    feature_story = _plain_user_story(feature_body)
    feature_acs = _extract_checklist(feature_body, "Acceptance Criteria")
    deps = _section_body(feature_body, "Dependencies")
    notes = _section_body(feature_body, "Notes")

    roadmap_lines: list[str] = []
    for i, t in enumerate(all_tasks, start=1):
        n = int(t.get("number") or 0)
        if not task_is_open(t):
            marker = "DONE"
        elif next_number and n == next_number:
            marker = "NEXT"
        else:
            marker = "TODO"
        roadmap_lines.append(f"{i}. [{marker}] #{n} — {t.get('title')}")

    next_story = ""
    next_acs: list[str] = []
    next_title = ""
    next_url = ""
    if next_task is not None:
        next_fields = fetch_issue_fields(next_number)
        next_title = str(next_fields.get("title") or next_task.get("title") or f"Task #{next_number}")
        next_url = str(next_fields.get("url") or next_task.get("url") or "")
        next_body = str(next_fields.get("body") or "")
        next_story = _plain_user_story(next_body) or feature_story
        next_acs = _extract_checklist(next_body, "Acceptance Criteria")

    def bullets(items: list[str]) -> str:
        return "\n".join(f"  - {item}" for item in items) if items else "  - (none listed)"

    persona = resolve_workflow_persona(
        feature_number, next_number if next_task is not None else None
    )
    persona_line = (
        f"- Persona: **{persona['label']}** (from {persona['source']}; "
        f"field `{persona_field_name()}`)"
    )

    lines = [
        "## Orientation facts (for skill `brief-active-task`)",
        "",
        "Timing: **right after Task creation** — not at `start-task`.",
        "Do **not** paste this block verbatim to the user.",
        "Compose a **top-down knowledge briefing** (wide → narrow) using these facts",
        "plus what you learn by reading the real codebase. Teach; do not recite buzzwords.",
        "Do **not** call `start-task` or implement product code in this turn.",
        "",
        "### Identifiers",
        f"- Feature #{feature_number}: {feature_title}"
        + (f" — {feature_url}" if feature_url else ""),
        (
            f"- First open Task #{next_number}: {next_title}"
            + (f" — {next_url}" if next_url else "")
            if next_task is not None
            else "- First open Task: (none — all Tasks done or missing)"
        ),
        f"- Build order: {len(all_tasks)} Task(s) (ascending issue number)",
        persona_line,
        "",
        "### Feature user story (raw)",
        feature_story or "(missing — infer carefully from title + ACs)",
        "",
        "### Feature acceptance criteria (full end state)",
        bullets(feature_acs),
        "",
        "### Dependencies / notes from Feature",
        deps or notes or "(none)",
        "",
        "### Build order (all Tasks)",
        *roadmap_lines,
        "",
        "### First open Task user story (raw)",
        next_story or "(missing)",
        "",
        "### First open Task acceptance criteria",
        bullets(next_acs if next_acs else feature_acs),
        "",
        "### Required user-visible shape (Summary + top-down prose)",
        "0. **Summary** (compact) — program 2–3 sentences + Feature 2–3 sentences + name first open Task;",
        "   orient only; do not teach the whole Feature here; avoid buzzword-only lines",
        "1. **Product / problem** — fuller paragraph ≈4–6 plain sentences (pain, Persona, offline why)",
        "2. **Feature when finished** — fuller paragraph ≈5–8 sentences of outcomes (not a bullet dump)",
        "3. **How we build it** — for each Task, ≈3–5 full sentences (what we add → why → what that enables)",
        "4. **Starting point** — three explanatory mini-paragraphs: already there / first Task / later Tasks",
        "5. **Done when (Feature)** — ≈4–6 full sentences of hand-checkable end-state checks",
        "",
        "Prose over stubs. Short sentences. Compact Summary; put teaching depth in sections 1–5.",
        "Do not paste this facts block to the user.",
        "Stop after the briefing; wait for the user to ask to implement the first Task.",
    ]
    return "\n".join(lines)


def build_task_orientation_briefing(
    feature_number: int,
    task: dict[str, Any],
    *,
    tasks: list[dict[str, Any]] | None = None,
) -> str:
    """Optional reprint via `orient-task`; primary briefing runs at Task creation."""
    return build_feature_orientation_briefing(feature_number, tasks=tasks)


def current_branch() -> str:
    proc = run_git(["rev-parse", "--abbrev-ref", "HEAD"])
    if proc.returncode != 0:
        return ""
    return proc.stdout.strip()


def branch_pattern(cfg: dict[str, Any] | None = None) -> str:
    cfg = cfg or load_config()
    return str(
        cfg.get("branchPattern")
        or r"^feature/(?P<number>\d+)-(?P<slug>[a-z0-9]+(?:-[a-z0-9]+)*)$"
    )


def parse_feature_from_branch(branch: str | None = None, cfg: dict[str, Any] | None = None) -> int | None:
    """Extract Feature issue number from `feature/<number>-<slug>` branches."""
    name = (branch if branch is not None else current_branch()).strip()
    if not name or name == "HEAD":
        return None
    # Drop remote prefix if present (e.g. origin/feature/7-foo)
    if name.count("/") >= 2 and not name.startswith("feature/"):
        parts = name.split("/", 1)
        name = parts[1]
    match = re.match(branch_pattern(cfg), name)
    if not match:
        return None
    try:
        return int(match.group("number"))
    except (IndexError, ValueError):
        return None


def detect_feature_from_text(text: str) -> int | None:
    patterns = [
        r"Feature:\s*.*?#(\d+)",
        r"\bfeature\s+#(\d+)\b",
        r"github\.com/[^/\s]+/[^/\s]+/issues/(\d+)",
        r"\bfeature/(\d+)-[a-z0-9-]+\b",
    ]
    for pat in patterns:
        match = re.search(pat, text, flags=re.I)
        if match:
            return int(match.group(1))
    return None


def resolve_feature_number(
    explicit: int | None = None,
    text: str | None = None,
    *,
    bind: bool = False,
) -> int | None:
    """Resolve Feature id: explicit → branch → prompt/text → runtime state."""
    if explicit is not None:
        feature = int(explicit)
    else:
        feature = parse_feature_from_branch()
        if feature is None and text:
            feature = detect_feature_from_text(text)
        if feature is None:
            state = load_state()
            raw = state.get("featureIssue")
            if isinstance(raw, int):
                feature = raw
            elif isinstance(raw, str) and raw.isdigit():
                feature = int(raw)
    if feature is not None and bind:
        set_feature_context(feature)
    return feature


def extract_new_branch_name(command: str) -> str | None:
    """Return branch name from `git checkout -b` / `git switch -c` commands."""
    patterns = [
        r"\bgit\s+checkout\s+(?:-[^\s]*b[^\s]*\s+|-[^\s]*\s+)*-b\s+(\S+)",
        r"\bgit\s+switch\s+(?:-[^\s]*c[^\s]*\s+|-[^\s]*\s+)*-c\s+(\S+)",
        r"\bgit\s+branch\s+(\S+)",
    ]
    for pat in patterns:
        match = re.search(pat, command)
        if match:
            name = match.group(1).strip().strip("'\"")
            # Ignore flags mistaken as names
            if name.startswith("-"):
                continue
            return name
    return None


def is_valid_feature_branch(name: str, cfg: dict[str, Any] | None = None) -> bool:
    return parse_feature_from_branch(name, cfg) is not None


def gh_graphql(query: str, variables: dict[str, Any] | None = None, timeout: int = 45) -> dict[str, Any]:
    payload = {"query": query, "variables": variables or {}}
    proc = subprocess.run(
        ["gh", "api", "graphql", "--input", "-"],
        cwd=str(REPO_ROOT),
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        timeout=timeout,
        check=False,
    )
    if proc.returncode != 0:
        log(f"gh graphql failed: {proc.stderr.strip() or proc.stdout.strip()}")
        return {"errors": [{"message": proc.stderr.strip() or proc.stdout.strip() or "graphql failed"}]}
    try:
        return json.loads(proc.stdout)
    except json.JSONDecodeError:
        return {"errors": [{"message": "invalid graphql json"}]}


def fetch_issue_node_id(task_number: int, cfg: dict[str, Any] | None = None) -> str | None:
    cfg = cfg or load_config()
    try:
        owner, name = owner_repo(cfg).split("/", 1)
    except RuntimeError:
        return None
    data = gh_graphql(
        """
        query($owner:String!, $name:String!, $number:Int!) {
          repository(owner:$owner, name:$name) {
            issue(number:$number) { id }
          }
        }
        """,
        {"owner": owner, "name": name, "number": int(task_number)},
    )
    try:
        return data["data"]["repository"]["issue"]["id"]
    except (KeyError, TypeError):
        return None


def resolve_project_v2(cfg: dict[str, Any] | None = None) -> dict[str, Any] | None:
    """Resolve configured Projects V2 board by title (user + repository scopes)."""
    cfg = cfg or load_config()
    title = str(cfg.get("projectTitle") or "").strip()
    if not title:
        return None
    try:
        owner, name = owner_repo(cfg).split("/", 1)
    except RuntimeError as exc:
        log(str(exc))
        return None

    data = gh_graphql(
        """
        query($owner:String!, $name:String!, $login:String!) {
          repository(owner:$owner, name:$name) {
            projectsV2(first:20) { nodes { id title number } }
          }
          user(login:$login) {
            projectsV2(first:20) { nodes { id title number } }
          }
        }
        """,
        {"owner": owner, "name": name, "login": owner},
    )
    nodes: list[dict[str, Any]] = []
    try:
        nodes.extend((((data.get("data") or {}).get("repository") or {}).get("projectsV2") or {}).get("nodes") or [])
    except AttributeError:
        pass
    try:
        nodes.extend((((data.get("data") or {}).get("user") or {}).get("projectsV2") or {}).get("nodes") or [])
    except AttributeError:
        pass

    wanted = title.casefold()
    for node in nodes:
        if str(node.get("title") or "").casefold() == wanted:
            return node
    log(f"project not found for title={title!r}")
    return None


def resolve_project_status_field(
    project_id: str, cfg: dict[str, Any] | None = None
) -> dict[str, Any] | None:
    cfg = cfg or load_config()
    field_name = str(cfg.get("projectStatusFieldName") or "Status").strip()
    data = gh_graphql(
        """
        query($id:ID!) {
          node(id:$id) {
            ... on ProjectV2 {
              fields(first:40) {
                nodes {
                  ... on ProjectV2SingleSelectField {
                    id
                    name
                    options { id name }
                  }
                }
              }
            }
          }
        }
        """,
        {"id": project_id},
    )
    try:
        fields = data["data"]["node"]["fields"]["nodes"]
    except (KeyError, TypeError):
        return None
    wanted = field_name.casefold()
    for field in fields:
        if not field or "options" not in field:
            continue
        if str(field.get("name") or "").casefold() == wanted:
            return field
    log(f"project status field not found: {field_name!r}")
    return None


def project_status_option_id(field: dict[str, Any], option_name: str) -> str | None:
    wanted = option_name.casefold()
    for option in field.get("options") or []:
        if str(option.get("name") or "").casefold() == wanted:
            return str(option.get("id"))
    return None


def fetch_issue_project_items(issue_id: str) -> list[dict[str, Any]]:
    """Return Projects V2 items linked to an issue (`id` + `project.id` / `project.title`)."""
    data = gh_graphql(
        """
        query($id:ID!) {
          node(id:$id) {
            ... on Issue {
              projectItems(first:20) {
                nodes { id project { id title } }
              }
            }
          }
        }
        """,
        {"id": issue_id},
    )
    try:
        items = data["data"]["node"]["projectItems"]["nodes"]
    except (KeyError, TypeError):
        return []
    return [item for item in (items or []) if isinstance(item, dict)]


def persona_field_name(cfg: dict[str, Any] | None = None) -> str:
    """Configured Planning Persona field name (default `Persona`)."""
    cfg = cfg or load_config()
    name = str(cfg.get("projectPersonaFieldName") or "Persona").strip()
    return name or "Persona"


def format_persona_label(personas: list[str] | None) -> str:
    """Display string for inject lines; empty → clear unset signal."""
    names = [str(p).strip() for p in (personas or []) if str(p).strip()]
    return ", ".join(names) if names else "(unset)"


def fetch_project_item_persona(item_id: str, field_name: str) -> list[str]:
    """Read Persona option names from a Projects V2 item (multi- or single-select)."""
    wanted = field_name.casefold()
    data = gh_graphql(
        """
        query($id:ID!) {
          node(id:$id) {
            ... on ProjectV2Item {
              fieldValues(first:40) {
                nodes {
                  ... on ProjectV2ItemFieldSingleSelectValue {
                    name
                    field { ... on ProjectV2FieldCommon { name } }
                  }
                  ... on ProjectV2ItemFieldMultiSelectValue {
                    options { name }
                    field { ... on ProjectV2FieldCommon { name } }
                  }
                }
              }
            }
          }
        }
        """,
        {"id": item_id},
    )
    try:
        nodes = data["data"]["node"]["fieldValues"]["nodes"]
    except (KeyError, TypeError):
        return []
    names: list[str] = []
    for node in nodes or []:
        if not isinstance(node, dict):
            continue
        field_meta = node.get("field") or {}
        if str(field_meta.get("name") or "").casefold() != wanted:
            continue
        options = node.get("options")
        if isinstance(options, list):
            for opt in options:
                if isinstance(opt, dict):
                    label = str(opt.get("name") or "").strip()
                    if label:
                        names.append(label)
            return names
        single = str(node.get("name") or "").strip()
        return [single] if single else []
    return []


def fetch_issue_persona(issue_number: int, cfg: dict[str, Any] | None = None) -> list[str]:
    """Persona values for an issue on the configured Planning project (empty if unset)."""
    cfg = cfg or load_config()
    if not cfg.get("projectTitle"):
        return []
    project = resolve_project_v2(cfg)
    if not project:
        return []
    issue_id = fetch_issue_node_id(int(issue_number), cfg)
    if not issue_id:
        return []
    planning_id = str(project["id"])
    item_id: str | None = None
    for item in fetch_issue_project_items(issue_id):
        if ((item.get("project") or {}).get("id")) == planning_id:
            item_id = str(item.get("id") or "") or None
            break
    if not item_id:
        return []
    try:
        return fetch_project_item_persona(item_id, persona_field_name(cfg))
    except Exception as exc:  # noqa: BLE001
        log(f"fetch_issue_persona failed for #{issue_number}: {exc}")
        return []


def resolve_workflow_persona(
    feature_number: int,
    task_number: int | None = None,
    cfg: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Resolve Persona for inject: Task override when set, else Feature; never crash."""
    cfg = cfg or load_config()
    feature_personas = fetch_issue_persona(int(feature_number), cfg)
    task_personas: list[str] = []
    source = "feature" if feature_personas else "unset"
    personas = list(feature_personas)
    if task_number is not None:
        task_personas = fetch_issue_persona(int(task_number), cfg)
        if task_personas:
            personas = list(task_personas)
            source = "task"
    return {
        "personas": personas,
        "source": source,
        "label": format_persona_label(personas),
        "featurePersonas": feature_personas,
        "taskPersonas": task_personas,
    }


def ensure_project_item(issue_id: str, project_id: str) -> str | None:
    for item in fetch_issue_project_items(issue_id):
        if ((item.get("project") or {}).get("id")) == project_id:
            return str(item.get("id"))

    added = gh_graphql(
        """
        mutation($project:ID!, $content:ID!) {
          addProjectV2ItemById(input:{projectId:$project, contentId:$content}) {
            item { id }
          }
        }
        """,
        {"project": project_id, "content": issue_id},
    )
    try:
        return added["data"]["addProjectV2ItemById"]["item"]["id"]
    except (KeyError, TypeError):
        log(f"failed to add issue to project: {added}")
        return None


def _config_string_list(raw: Any, *, default: list[str]) -> list[str]:
    if raw is None:
        return list(default)
    if isinstance(raw, str):
        title = raw.strip()
        return [title] if title else []
    titles: list[str] = []
    for entry in raw or []:
        title = str(entry or "").strip()
        if title:
            titles.append(title)
    return titles


def roadmap_project_titles(cfg: dict[str, Any] | None = None) -> list[str]:
    """Roadmap (and similar) boards that only Feature/Bug may remain on."""
    cfg = cfg or load_config()
    # Prefer roadmapProjectTitles; accept legacy taskProjectDenyTitles.
    if "roadmapProjectTitles" in cfg:
        return _config_string_list(cfg.get("roadmapProjectTitles"), default=["JudoSphere Roadmap 2027"])
    if "taskProjectDenyTitles" in cfg:
        return _config_string_list(cfg.get("taskProjectDenyTitles"), default=["JudoSphere Roadmap 2027"])
    return ["JudoSphere Roadmap 2027"]


def roadmap_allowed_issue_types(cfg: dict[str, Any] | None = None) -> list[str]:
    """Issue types allowed on Roadmap boards (templates: Feature + Bug only)."""
    cfg = cfg or load_config()
    return _config_string_list(cfg.get("roadmapAllowedIssueTypes"), default=["Feature", "Bug"])


def task_project_deny_titles(cfg: dict[str, Any] | None = None) -> list[str]:
    """Deprecated alias for `roadmap_project_titles` (kept for older callers/tests)."""
    return roadmap_project_titles(cfg)


def issue_allowed_on_roadmap(
    issue_type_name: str | None,
    issue_title: str | None,
    cfg: dict[str, Any] | None = None,
) -> bool:
    """True only for Feature/Bug (by issue type or matching title prefix)."""
    cfg = cfg or load_config()
    allowed = roadmap_allowed_issue_types(cfg)
    allowed_fold = {name.casefold() for name in allowed}
    type_name = str(issue_type_name or "").strip()
    if type_name and type_name.casefold() in allowed_fold:
        return True
    title = str(issue_title or "").strip()
    for name in allowed:
        prefix = f"{name}:"
        if title.casefold().startswith(prefix.casefold()):
            return True
    return False


def fetch_issue_type_and_title(issue_id: str) -> tuple[str | None, str | None]:
    data = gh_graphql(
        """
        query($id:ID!) {
          node(id:$id) {
            ... on Issue {
              title
              issueType { name }
            }
          }
        }
        """,
        {"id": issue_id},
    )
    try:
        node = data["data"]["node"] or {}
    except (KeyError, TypeError):
        return None, None
    type_name = ((node.get("issueType") or {}) or {}).get("name")
    title = node.get("title")
    return (
        str(type_name) if type_name else None,
        str(title) if title else None,
    )


def delete_project_v2_item(project_id: str, item_id: str) -> bool:
    data = gh_graphql(
        """
        mutation($projectId:ID!, $itemId:ID!) {
          deleteProjectV2Item(input:{projectId:$projectId, itemId:$itemId}) {
            deletedItemId
          }
        }
        """,
        {"projectId": project_id, "itemId": item_id},
    )
    if data.get("errors"):
        log(f"deleteProjectV2Item failed: {data['errors']}")
        return False
    try:
        return bool(data["data"]["deleteProjectV2Item"]["deletedItemId"])
    except (KeyError, TypeError):
        return False


def ensure_task_projects(issue_number: int, cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    """Ensure Planning membership; strip Roadmap unless issue type is Feature or Bug."""
    cfg = cfg or load_config()
    result: dict[str, Any] = {
        "task": int(issue_number),
        "ok": False,
        "planningItemId": None,
        "removed": [],
        "issueType": None,
        "roadmapAllowed": False,
    }
    if not cfg.get("projectTitle"):
        result["skipped"] = "project-unconfigured"
        return result

    project = resolve_project_v2(cfg)
    if not project:
        result["error"] = "project-not-found"
        return result

    issue_id = fetch_issue_node_id(int(issue_number), cfg)
    if not issue_id:
        result["error"] = "issue-not-found"
        return result

    issue_type, issue_title = fetch_issue_type_and_title(issue_id)
    result["issueType"] = issue_type
    allowed_on_roadmap = issue_allowed_on_roadmap(issue_type, issue_title, cfg)
    result["roadmapAllowed"] = allowed_on_roadmap

    planning_id = str(project["id"])
    item_id = ensure_project_item(issue_id, planning_id)
    if not item_id:
        result["error"] = "project-item-missing"
        return result
    result["planningItemId"] = item_id

    if allowed_on_roadmap:
        result["ok"] = True
        return result

    deny = {title.casefold() for title in roadmap_project_titles(cfg)}
    removed: list[dict[str, str]] = []
    for item in fetch_issue_project_items(issue_id):
        project_meta = item.get("project") or {}
        project_item_id = str(item.get("id") or "")
        project_id = str(project_meta.get("id") or "")
        title = str(project_meta.get("title") or "")
        if not project_item_id or not project_id:
            continue
        if project_id == planning_id:
            continue
        if title.casefold() not in deny:
            continue
        if delete_project_v2_item(project_id, project_item_id):
            removed.append({"projectId": project_id, "itemId": project_item_id, "title": title})
            log(
                f"Removed #{issue_number} ({issue_type or issue_title or 'unknown'}) "
                f"from Roadmap board {title!r}"
            )

    result["removed"] = removed
    result["ok"] = True
    return result


def set_project_item_status(issue_number: int, status_name: str, cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    """Set Projects V2 Status option for an issue (e.g. In progress / Done)."""
    cfg = cfg or load_config()
    result: dict[str, Any] = {"task": issue_number, "projectStatus": status_name, "ok": False}
    if not cfg.get("projectTitle") or not status_name:
        result["skipped"] = "project-status-unconfigured"
        return result

    project = resolve_project_v2(cfg)
    if not project:
        result["error"] = "project-not-found"
        return result
    field = resolve_project_status_field(str(project["id"]), cfg)
    if not field:
        result["error"] = "status-field-not-found"
        return result
    option_id = project_status_option_id(field, status_name)
    if not option_id:
        result["error"] = f"status-option-not-found:{status_name}"
        return result
    membership = ensure_task_projects(int(issue_number), cfg)
    if not membership.get("ok"):
        result["error"] = membership.get("error") or membership.get("skipped") or "project-item-missing"
        result["membership"] = membership
        return result
    item_id = membership.get("planningItemId")
    if not item_id:
        result["error"] = "project-item-missing"
        return result
    result["membership"] = membership

    updated = gh_graphql(
        """
        mutation($project:ID!, $item:ID!, $field:ID!, $option:String!) {
          updateProjectV2ItemFieldValue(
            input:{
              projectId:$project
              itemId:$item
              fieldId:$field
              value:{ singleSelectOptionId:$option }
            }
          ) {
            projectV2Item { id }
          }
        }
        """,
        {
            "project": str(project["id"]),
            "item": item_id,
            "field": str(field["id"]),
            "option": option_id,
        },
    )
    if updated.get("errors"):
        result["error"] = updated["errors"]
        log(f"set project status failed for #{issue_number}: {updated['errors']}")
        return result
    result["ok"] = True
    log(f"Set project status for #{issue_number} → {status_name}")
    return result


def set_issue_planning_status(issue_number: int, status_id: str) -> bool:
    issue_id = fetch_issue_node_id(issue_number)
    if not issue_id or not status_id:
        return False
    data = gh_graphql(
        """
        mutation($issueId:ID!, $statusId:ID!) {
          setIssueStatus(input:{issueId:$issueId, statusId:$statusId}) {
            issue { number state status { name } }
          }
        }
        """,
        {"issueId": issue_id, "statusId": status_id},
    )
    if data.get("errors"):
        log(f"setIssueStatus failed for #{issue_number}: {data['errors']}")
        return False
    log(f"setIssueStatus for #{issue_number}: {json.dumps(data.get('data'))}")
    return True


def mark_issue_in_progress(issue_number: int) -> dict[str, Any]:
    """Mark an issue (Feature or Task) as In progress (project Status + optional planning status)."""
    cfg = load_config()
    result: dict[str, Any] = {"issue": issue_number, "status": "unknown"}
    planning_id = cfg.get("inProgressStatusId") or os.environ.get("FEATURE_TASK_IN_PROGRESS_STATUS_ID")
    if planning_id and set_issue_planning_status(int(issue_number), str(planning_id)):
        result["status"] = "planning-status-in-progress"

    project_name = str(cfg.get("inProgressStatusName") or "In progress")
    project_result = set_project_item_status(int(issue_number), project_name, cfg)
    result["project"] = project_result
    if project_result.get("ok"):
        result["status"] = (
            "project-status-in-progress"
            if result["status"] == "unknown"
            else f"{result['status']}+project"
        )
    elif project_result.get("error") and result["status"] == "unknown":
        result["error"] = project_result.get("error")
    return result


def mark_feature_in_progress(feature_number: int) -> dict[str, Any]:
    """Set Feature project Status to In progress (used when Tasks are created).

    Also queues a one-shot Feature orientation briefing for the next Cursor inject —
    the pedagogical briefing belongs to Task *creation*, not to `start-task`.
    """
    result = mark_issue_in_progress(int(feature_number))
    result["feature"] = int(feature_number)
    tasks = fetch_feature_tasks(int(feature_number))
    orientation = build_feature_orientation_briefing(int(feature_number), tasks=tasks)
    state = load_state()
    state.update(
        {
            "featureIssue": int(feature_number),
            "pendingFeatureOrientation": True,
            "taskOrientationBriefing": orientation,
            "injectWorkflowContext": True,
            # Clear any stale start-task orientation flag.
            "pendingTaskOrientation": False,
        }
    )
    save_state(state)
    result["orientationQueued"] = True
    result["orientation"] = orientation
    return result


def mark_task_in_progress(task_number: int) -> dict[str, Any]:
    """Mark the active Task as In progress (project Status + optional planning status)."""
    result = mark_issue_in_progress(int(task_number))
    result["task"] = int(task_number)
    return result


def cfg_status_label(kind: str) -> str:
    cfg = load_config()
    if kind == "inProgress":
        return str(cfg.get("inProgressStatusName") or "In progress")
    if kind == "done":
        return str(cfg.get("doneStatusName") or "Done")
    return kind


def bind_active_task(task: dict[str, Any]) -> dict[str, Any]:
    """Persist active Task in local state only (no project Status change)."""
    return {
        "activeTaskIssue": int(task["number"]),
        "activeTaskTitle": task.get("title"),
        "activeTaskUrl": task.get("url"),
    }


def activate_task(task: dict[str, Any], *, previous_active: int | None = None) -> dict[str, Any]:
    """Persist active Task and set project Status to In progress when starting implementation."""
    number = int(task["number"])
    state_update = bind_active_task(task)
    if previous_active != number:
        status_result = mark_task_in_progress(number)
        state_update["activeTaskStatus"] = status_result.get("status")
    return state_update


def start_task(task_number: int | None = None) -> dict[str, Any]:
    """Start implementing a Task: bind it locally and set project Status to In progress."""
    state = load_state()
    feature = _coerce_issue_number(state.get("featureIssue"))
    if feature is None:
        feature = parse_feature_from_branch(current_branch())
    if feature is None:
        return {"ok": False, "error": "no-feature-bound"}

    tasks = fetch_feature_tasks(int(feature))
    open_tasks = [t for t in tasks if task_is_open(t)]
    if not open_tasks:
        return {"ok": False, "error": "no-open-tasks", "featureIssue": int(feature)}

    target = task_number
    if target is None:
        target = int(open_tasks[0]["number"])
    task = next((t for t in open_tasks if int(t["number"]) == int(target)), None)
    if task is None:
        return {
            "ok": False,
            "error": "task-not-open-or-not-child",
            "featureIssue": int(feature),
            "task": int(target),
        }

    previous_active = _coerce_issue_number(state.get("activeTaskIssue"))
    activated = activate_task(task, previous_active=previous_active)
    new_state = {
        "featureIssue": int(feature),
        "allowCommit": bool(state.get("allowCommit")),
        **activated,
        # Briefing already happened at Task creation; do not re-queue here.
        "pendingTaskOrientation": False,
        "pendingFeatureOrientation": False,
        "taskOrientationBriefing": None,
        "injectWorkflowContext": True,
    }
    save_state(new_state)
    return {
        "ok": True,
        "featureIssue": int(feature),
        "allowCommit": bool(state.get("allowCommit")),
        **activated,
    }


def mark_task_done(task_number: int, commit_sha: str | None = None) -> dict[str, Any]:
    cfg = load_config()
    done_status_id = cfg.get("doneStatusId") or os.environ.get("FEATURE_TASK_DONE_STATUS_ID")
    result: dict[str, Any] = {"task": task_number, "status": "unknown"}

    try:
        owner_repo(cfg)
    except RuntimeError as exc:
        result["error"] = str(exc)
        log(str(exc))
        return result

    if done_status_id and set_issue_planning_status(int(task_number), str(done_status_id)):
        result["status"] = "planning-status-done"

    done_name = str(cfg.get("doneStatusName") or "Done")
    project_result = set_project_item_status(int(task_number), done_name, cfg)
    result["project"] = project_result
    if project_result.get("ok") and result["status"] == "unknown":
        result["status"] = "project-status-done"

    if not cfg.get("closeTaskOnDone", True) and result["status"] in {
        "planning-status-done",
        "project-status-done",
    }:
        return result

    sha = commit_sha or run_git(["rev-parse", "--short", "HEAD"]).stdout.strip()
    comment = f"Marked done after commit `{sha}` (generic Feature/Task workflow)."
    close_proc = run_gh(
        [
            "issue",
            "close",
            str(task_number),
            "--repo",
            owner_repo(cfg),
            "--reason",
            "completed",
            "--comment",
            comment,
        ]
    )
    if close_proc.returncode == 0:
        result["status"] = "closed-completed" if result["status"] == "unknown" else result["status"]
        log(f"Closed task #{task_number} as completed ({sha})")
    else:
        if "already closed" in (close_proc.stderr or "").lower():
            result["status"] = "already-closed"
        else:
            result["error"] = close_proc.stderr.strip()
            log(f"Failed to close #{task_number}: {close_proc.stderr.strip()}")

    state = load_state()
    if state.get("activeTaskIssue") in {task_number, str(task_number)}:
        feature = state.get("featureIssue")
        if feature:
            set_feature_context(int(feature))
        else:
            state["activeTaskIssue"] = None
            save_state(state)
    return result


def latest_commit_message() -> str:
    return run_git(["log", "-1", "--pretty=%B"]).stdout


def handle_mark_done_from_commit() -> int:
    message = latest_commit_message()
    task_number = resolve_active_task_number(message)
    if not task_number:
        log("mark-done: no active task or Refs # in commit message")
        print("feature-task-workflow: no task to mark done", file=sys.stderr)
        return 0
    result = mark_task_done(int(task_number))
    print(json.dumps(result))
    return 0 if "error" not in result else 1


def cursor_session_start(_payload: dict[str, Any]) -> dict[str, Any]:
    return {"additional_context": build_next_task_context()}


def cursor_before_shell(payload: dict[str, Any]) -> dict[str, Any]:
    command = str(payload.get("command") or "")
    cfg = load_config()
    new_branch = extract_new_branch_name(command)
    if new_branch and not is_valid_feature_branch(new_branch, cfg):
        return {
            "permission": "ask",
            "user_message": (
                f"Branch `{new_branch}` is not `feature/<issueNumber>-<short-description>`. "
                "Approve only if this is intentional (non-Feature work)."
            ),
            "agent_message": (
                "Feature work must use branches like `feature/7-app-shell-navigation`. "
                "Rename/recreate the branch so hooks/skills can parse the Feature issue id."
            ),
        }
    if new_branch and is_valid_feature_branch(new_branch, cfg):
        feature = parse_feature_from_branch(new_branch, cfg)
        if feature is not None:
            set_feature_context(feature)
    if not is_git_commit_command(command):
        return {"permission": "allow"}
    if not cfg.get("requireCommitApproval", True):
        return {"permission": "allow"}
    return {
        "permission": "ask",
        "user_message": (
            "Feature/Task workflow: review the diff before allowing this git commit. "
            "Approve only after you reviewed the Task changes."
        ),
        "agent_message": (
            "A git commit was gated by the Feature/Task workflow hook. "
            "Do not retry committing until the user has reviewed and approved. "
            "Include `Refs #<taskNumber>` in the commit message."
        ),
    }


def cursor_after_shell(payload: dict[str, Any]) -> dict[str, Any]:
    command = str(payload.get("command") or "")
    output = str(payload.get("output") or "")
    if not is_git_commit_command(command):
        return {}
    failed = bool(
        re.search(r"(^|\n)error:|(^|\n)fatal:|hook declined|commit.*failed", output, flags=re.I)
    )
    if failed:
        return {
            "additional_context": "git commit appears to have failed; Task was not marked Done."
        }
    message = latest_commit_message()
    task_number = resolve_active_task_number(message)
    if not task_number:
        return {
            "additional_context": (
                "Commit finished, but no active Task / Refs # found to mark Done. "
                "Bind a Feature (`engine.py set-feature <n>`) or reference the Task in the commit message."
            )
        }
    result = mark_task_done(int(task_number))
    return {
        "additional_context": (
            f"Feature/Task workflow: marked Task #{task_number} as Done ({result.get('status')}). "
            "Only start the next Task when the user asks."
        )
    }


def cursor_before_prompt(payload: dict[str, Any]) -> dict[str, Any]:
    """Bind Feature from branch (preferred) or prompt.

    Cursor `beforeSubmitPrompt` cannot inject `additional_context` (only continue/deny).
    We set `injectWorkflowContext` so the next `postToolUse` hook injects Feature/Task
    guidance (including “create Tasks first” via skill `create-feature-tasks`).
    """
    prompt = str(payload.get("prompt") or "")
    workflowish = bool(
        re.search(
            r"\b(implement|umsetzen|feature|task|tasks?\s+anlegen|create\s+tasks?|branch)\b",
            prompt,
            flags=re.I,
        )
    )
    feature = resolve_feature_number(text=prompt, bind=bool(workflowish or parse_feature_from_branch()))
    if feature is not None:
        build_next_task_context(feature)
    if feature or workflowish or load_state().get("featureIssue"):
        state = load_state()
        state["injectWorkflowContext"] = True
        save_state(state)
    return {"continue": True}


def cursor_post_tool(_payload: dict[str, Any]) -> dict[str, Any]:
    """Inject Feature/Task workflow context once after the user prompt (Cursor bridge)."""
    state = load_state()
    parts: list[str] = []
    want_workflow = bool(state.get("injectWorkflowContext"))
    if state.get("pendingFeatureOrientation") or state.get("pendingTaskOrientation"):
        briefing = str(state.get("taskOrientationBriefing") or "").strip()
        if not briefing:
            feature = _coerce_issue_number(state.get("featureIssue"))
            if feature is not None:
                briefing = build_feature_orientation_briefing(int(feature))
        if briefing:
            parts.append(briefing)
        # Clear one-shot flags on disk before other builders rewrite state.
        state["pendingFeatureOrientation"] = False
        state["pendingTaskOrientation"] = False
        state["taskOrientationBriefing"] = None
        state["injectWorkflowContext"] = False
        save_state(state)
    elif want_workflow:
        state["injectWorkflowContext"] = False
        save_state(state)

    if want_workflow:
        parts.append(build_next_task_context())
    if not parts:
        return {}
    return {"additional_context": "\n\n".join(parts)}


def main(argv: list[str]) -> int:
    if len(argv) >= 2 and argv[1] == "mark-done":
        return handle_mark_done_from_commit()

    if len(argv) >= 3 and argv[1] == "set-feature":
        feature = int(argv[2])
        state = set_feature_context(feature)
        print(json.dumps(state, indent=2))
        return 0

    if len(argv) >= 2 and argv[1] == "from-branch":
        branch = current_branch()
        feature = parse_feature_from_branch(branch)
        result = {"branch": branch, "featureIssue": feature}
        if feature is not None:
            result.update(set_feature_context(feature))
        print(json.dumps(result, indent=2))
        return 0 if feature is not None else 1

    if len(argv) >= 2 and argv[1] == "next-context":
        feature = int(argv[2]) if len(argv) >= 3 else None
        print(build_next_task_context(feature))
        return 0

    if len(argv) >= 2 and argv[1] == "mark-feature-in-progress":
        feature = int(argv[2]) if len(argv) >= 3 else _coerce_issue_number(load_state().get("featureIssue"))
        if feature is None:
            feature = parse_feature_from_branch(current_branch())
        if feature is None:
            print("feature-task-workflow: no Feature to mark in progress", file=sys.stderr)
            return 1
        result = mark_feature_in_progress(int(feature))
        print(json.dumps(result, indent=2))
        return 0 if result.get("status") != "unknown" or result.get("project", {}).get("ok") else 1

    if len(argv) >= 2 and argv[1] == "start-task":
        task = int(argv[2]) if len(argv) >= 3 else None
        result = start_task(task)
        # Print machine JSON on stdout; orientation is also in result["orientation"]
        # and queued for Cursor postToolUse injection.
        print(json.dumps({k: v for k, v in result.items() if k != "orientation"}, indent=2))
        if result.get("ok") and result.get("orientation"):
            print("\n" + str(result["orientation"]), file=sys.stderr)
        return 0 if result.get("ok") else 1

    if len(argv) >= 2 and argv[1] == "orient-task":
        state = load_state()
        feature = _coerce_issue_number(state.get("featureIssue"))
        if feature is None:
            feature = parse_feature_from_branch(current_branch())
        if feature is None:
            print("feature-task-workflow: need Feature (orient-task after Task creation)", file=sys.stderr)
            return 1
        tasks = fetch_feature_tasks(int(feature))
        print(build_feature_orientation_briefing(int(feature), tasks=tasks))
        return 0

    if len(argv) >= 2 and argv[1] == "ensure-task-projects":
        if len(argv) < 3:
            print(
                "feature-task-workflow: usage: engine.py ensure-task-projects <issue> [issue…]",
                file=sys.stderr,
            )
            return 2
        results = [ensure_task_projects(int(raw)) for raw in argv[2:]]
        print(json.dumps(results if len(results) > 1 else results[0], indent=2))
        return 0 if all(item.get("ok") or item.get("skipped") for item in results) else 1

    if len(argv) >= 2 and argv[1] == "prime-feature-fields":
        # After Task creation: fill Planning (+ Roadmap for Feature/Bug) fields.
        import prime_feature_fields as _prime

        return _prime.run_cli(argv[2:])

    if len(argv) >= 2 and argv[1] == "cursor":
        mode = argv[2] if len(argv) >= 3 else ""
        payload = read_stdin_json()
        if mode == "sessionStart":
            emit(cursor_session_start(payload))
        elif mode == "beforeShell":
            emit(cursor_before_shell(payload))
        elif mode == "afterShell":
            emit(cursor_after_shell(payload))
        elif mode == "beforePrompt":
            emit(cursor_before_prompt(payload))
        elif mode == "postTool":
            emit(cursor_post_tool(payload))
        else:
            emit({})
        return 0

    print(
        "usage: engine.py [mark-done|set-feature <n>|from-branch|next-context [n]|"
        "mark-feature-in-progress [n]|start-task [n]|orient-task [n]|"
        "ensure-task-projects <n> [n…]|prime-feature-fields <n> [flags]|cursor <mode>]",
        file=sys.stderr,
    )
    return 2


if __name__ == "__main__":
    try:
        raise SystemExit(main(sys.argv))
    except Exception as exc:  # noqa: BLE001
        log(f"unhandled error: {exc}")
        if len(sys.argv) >= 2 and sys.argv[1] == "cursor":
            if len(sys.argv) >= 3 and sys.argv[2] == "beforeShell":
                emit({"permission": "allow"})
            elif len(sys.argv) >= 3 and sys.argv[2] == "beforePrompt":
                emit({"continue": True})
            else:
                emit({})
            raise SystemExit(0)
        raise SystemExit(1)
