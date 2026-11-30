#!/usr/bin/env python3
"""Sync Persona SSOT (personas.json) → generated docs and GitHub Project field options.

Usage:
  python3 .workflow/feature-task/sync_personas.py render   # regenerate derived files
  python3 .workflow/feature-task/sync_personas.py sync     # push options to Planning + Roadmap
  python3 .workflow/feature-task/sync_personas.py check    # verify docs + GitHub match SSOT
  python3 .workflow/feature-task/sync_personas.py all      # render then sync
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

import engine

ROOT = Path(__file__).resolve().parents[2]
SSOT_PATH = Path(__file__).resolve().parent / "personas.json"

MARKER_START = "<!-- personas:generated:start -->"
MARKER_END = "<!-- personas:generated:end -->"

PERSONA_DECISIONS_PATH = ROOT / ".cursor" / "rules" / "persona-decisions.md"
README_PATH = ROOT / ".workflow" / "feature-task" / "README.md"
FEATURE_TEMPLATE_PATH = ROOT / ".github" / "ISSUE_TEMPLATE" / "feature.yml"


def load_ssot(path: Path | None = None) -> dict[str, Any]:
    ssot_path = path or SSOT_PATH
    data = json.loads(ssot_path.read_text(encoding="utf-8"))
    personas = data.get("personas")
    if not isinstance(personas, list) or not personas:
        raise SystemExit(f"Invalid SSOT: {ssot_path} must contain a non-empty personas array")
    for i, p in enumerate(personas):
        for key in ("name", "color", "description", "summary", "surface", "constraints"):
            if not str((p or {}).get(key, "")).strip():
                raise SystemExit(f"Invalid SSOT persona[{i}]: missing {key}")
    return data


def replace_generated_block(text: str, body: str, *, path: Path) -> str:
    if MARKER_START not in text or MARKER_END not in text:
        raise SystemExit(
            f"{path}: missing markers {MARKER_START!r} / {MARKER_END!r}. "
            "Add them around the generated Persona section."
        )
    # Preserve leading whitespace on the start-marker line (e.g. YAML markdown blocks).
    indent_match = re.search(r"^(?P<indent>[ \t]*)" + re.escape(MARKER_START), text, re.MULTILINE)
    indent = indent_match.group("indent") if indent_match else ""
    pattern = re.compile(
        r"[ \t]*" + re.escape(MARKER_START) + r".*?" + r"[ \t]*" + re.escape(MARKER_END),
        re.DOTALL,
    )
    replacement = (
        f"{indent}{MARKER_START}\n{body.rstrip()}\n{indent}{MARKER_END}"
    )
    new_text, n = pattern.subn(replacement, text, count=1)
    if n != 1:
        raise SystemExit(f"{path}: expected exactly one generated block, found {n}")
    return new_text


def render_persona_decisions_table(personas: list[dict[str, Any]]) -> str:
    lines = [
        "| Persona | Summary | Typical surface | Implementation constraints |",
        "| --- | --- | --- | --- |",
    ]
    for p in personas:
        lines.append(
            f"| **{p['name']}** | {p['summary']} | {p['surface']} | {p['constraints']} |"
        )
    lines.append("")
    lines.append(
        "_Generated from `.workflow/feature-task/personas.json`. "
        "Edit the JSON, then run `python3 .workflow/feature-task/sync_personas.py render`._"
    )
    return "\n".join(lines)


def render_readme_table(personas: list[dict[str, Any]]) -> str:
    lines = [
        "| Option | Role (summary) |",
        "| --- | --- |",
    ]
    for p in personas:
        lines.append(f"| {p['name']} | {p['summary']} |")
    lines.append("")
    lines.append(
        "_Generated from `personas.json`. "
        "Run `python3 .workflow/feature-task/sync_personas.py render` after edits._"
    )
    return "\n".join(lines)


def render_feature_template_options_line(personas: list[dict[str, Any]]) -> str:
    names = ", ".join(p["name"] for p in personas)
    return f"        Persona options: {names}."


def derived_bodies(ssot: dict[str, Any]) -> dict[Path, str]:
    personas = ssot["personas"]
    return {
        PERSONA_DECISIONS_PATH: render_persona_decisions_table(personas),
        README_PATH: render_readme_table(personas),
        FEATURE_TEMPLATE_PATH: render_feature_template_options_line(personas),
    }


def render_derived(ssot: dict[str, Any]) -> list[Path]:
    changed: list[Path] = []
    for path, body in derived_bodies(ssot).items():
        old = path.read_text(encoding="utf-8")
        new = replace_generated_block(old, body, path=path)
        if new != old:
            path.write_text(new, encoding="utf-8")
            changed.append(path)
            print(f"updated {path.relative_to(ROOT)}")
        else:
            print(f"unchanged {path.relative_to(ROOT)}")
    return changed


def github_option_specs(ssot: dict[str, Any]) -> list[dict[str, str]]:
    return [
        {
            "name": p["name"],
            "description": p["description"],
            "color": p["color"],
        }
        for p in ssot["personas"]
    ]


def merge_option_inputs(
    desired: list[dict[str, str]],
    existing: list[dict[str, Any]],
) -> list[dict[str, str]]:
    """Build updateProjectV2Field multiSelectOptions, preserving ids when possible.

    Match by name first; leftover existing option ids are reused in order for renames
    so item assignments survive option renames.
    """
    remaining = list(existing)
    by_name = {str(o.get("name") or ""): o for o in remaining}
    used_ids: set[str] = set()
    merged: list[dict[str, str]] = []

    for spec in desired:
        match = by_name.get(spec["name"])
        entry = {
            "name": spec["name"],
            "description": spec["description"],
            "color": spec["color"],
        }
        if match and str(match.get("id") or "") and str(match["id"]) not in used_ids:
            entry["id"] = str(match["id"])
            used_ids.add(entry["id"])
        merged.append(entry)

    leftovers = [o for o in remaining if str(o.get("id") or "") not in used_ids]
    for entry in merged:
        if "id" in entry:
            continue
        if not leftovers:
            break
        old = leftovers.pop(0)
        oid = str(old.get("id") or "")
        if oid:
            entry["id"] = oid
            used_ids.add(oid)
    return merged


def resolve_project_by_title(title: str, cfg: dict[str, Any] | None = None) -> dict[str, Any] | None:
    cfg = cfg or engine.load_config()
    wanted = title.strip()
    if not wanted:
        return None
    try:
        owner, name = engine.owner_repo(cfg).split("/", 1)
    except RuntimeError as exc:
        raise SystemExit(str(exc)) from exc

    data = engine.gh_graphql(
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
    if data.get("errors"):
        raise SystemExit(f"graphql error resolving project {wanted!r}: {data['errors']}")

    nodes: list[dict[str, Any]] = []
    try:
        nodes.extend(
            (((data.get("data") or {}).get("repository") or {}).get("projectsV2") or {}).get("nodes")
            or []
        )
    except AttributeError:
        pass
    try:
        nodes.extend(
            (((data.get("data") or {}).get("user") or {}).get("projectsV2") or {}).get("nodes") or []
        )
    except AttributeError:
        pass

    fold = wanted.casefold()
    for node in nodes:
        if str(node.get("title") or "").casefold() == fold:
            return node
    return None


def fetch_persona_field(project_id: str, field_name: str) -> dict[str, Any] | None:
    data = engine.gh_graphql(
        """
        query($id:ID!, $name:String!) {
          node(id:$id) {
            ... on ProjectV2 {
              field(name:$name) {
                ... on ProjectV2MultiSelectField {
                  id
                  name
                  dataType
                  multiSelectOptions { id name description color }
                }
                ... on ProjectV2SingleSelectField {
                  id
                  name
                  dataType
                  options { id name description color }
                }
              }
            }
          }
        }
        """,
        {"id": project_id, "name": field_name},
    )
    if data.get("errors"):
        raise SystemExit(f"graphql error reading field {field_name!r}: {data['errors']}")
    try:
        field = data["data"]["node"]["field"]
    except (KeyError, TypeError):
        return None
    return field if isinstance(field, dict) else None


def persona_option_names(field: dict[str, Any]) -> list[str]:
    opts = field.get("multiSelectOptions")
    if not isinstance(opts, list):
        opts = field.get("options") or []
    names: list[str] = []
    for opt in opts:
        if isinstance(opt, dict) and opt.get("name"):
            names.append(str(opt["name"]))
    return names


def sync_project_persona_field(
    project: dict[str, Any],
    *,
    field_name: str,
    desired: list[dict[str, str]],
) -> None:
    title = str(project.get("title") or project.get("id"))
    field = fetch_persona_field(str(project["id"]), field_name)
    if not field:
        raise SystemExit(f"{title}: field {field_name!r} not found")
    data_type = str(field.get("dataType") or "")
    if data_type != "MULTI_SELECT":
        raise SystemExit(f"{title}: {field_name!r} is {data_type!r}, expected MULTI_SELECT")

    existing = field.get("multiSelectOptions") or []
    if not isinstance(existing, list):
        existing = []
    options = merge_option_inputs(desired, existing)
    data = engine.gh_graphql(
        """
        mutation($input: UpdateProjectV2FieldInput!) {
          updateProjectV2Field(input: $input) {
            projectV2Field {
              ... on ProjectV2MultiSelectField {
                id
                name
                multiSelectOptions { id name description color }
              }
            }
          }
        }
        """,
        {
            "input": {
                "fieldId": field["id"],
                "multiSelectOptions": options,
            }
        },
        timeout=60,
    )
    if data.get("errors"):
        raise SystemExit(f"{title}: update failed: {data['errors']}")
    updated = (
        ((data.get("data") or {}).get("updateProjectV2Field") or {}).get("projectV2Field") or {}
    )
    actual = persona_option_names(updated) if updated else []
    expected = [o["name"] for o in desired]
    if actual and actual != expected:
        raise SystemExit(
            f"{title}: after sync options mismatch.\n  expected: {expected}\n  actual:   {actual}"
        )
    print(f"synced {title} ({len(expected)} options)")


def iter_persona_projects(cfg: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    cfg = cfg or engine.load_config()
    titles = [str(cfg.get("projectTitle") or "").strip()]
    titles.extend(engine.roadmap_project_titles(cfg))
    seen: set[str] = set()
    projects: list[dict[str, Any]] = []
    for title in titles:
        if not title or title.casefold() in seen:
            continue
        seen.add(title.casefold())
        project = resolve_project_by_title(title, cfg)
        if not project:
            raise SystemExit(f"project not found: {title!r}")
        projects.append(project)
    return projects


def sync_github(ssot: dict[str, Any]) -> None:
    cfg = engine.load_config()
    field_name = engine.persona_field_name(cfg)
    desired = github_option_specs(ssot)
    for project in iter_persona_projects(cfg):
        sync_project_persona_field(project, field_name=field_name, desired=desired)


def check_derived(ssot: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    for path, body in derived_bodies(ssot).items():
        text = path.read_text(encoding="utf-8")
        try:
            rebuilt = replace_generated_block(text, body, path=path)
        except SystemExit as exc:
            errors.append(str(exc))
            continue
        if rebuilt != text:
            errors.append(
                f"{path.relative_to(ROOT)}: generated block out of date "
                "(run sync_personas.py render)"
            )
    return errors


def check_github(ssot: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    cfg = engine.load_config()
    field_name = engine.persona_field_name(cfg)
    expected = [p["name"] for p in ssot["personas"]]
    for project in iter_persona_projects(cfg):
        title = str(project.get("title") or project.get("id"))
        field = fetch_persona_field(str(project["id"]), field_name)
        if not field:
            errors.append(f"{title}: field {field_name!r} missing")
            continue
        if str(field.get("dataType") or "") != "MULTI_SELECT":
            errors.append(
                f"{title}: {field_name!r} dataType is {field.get('dataType')!r}, "
                "expected MULTI_SELECT"
            )
        actual = persona_option_names(field)
        if actual != expected:
            errors.append(
                f"{title}: Persona options mismatch.\n"
                f"  expected: {expected}\n"
                f"  actual:   {actual}"
            )
    return errors


def cmd_render(_args: argparse.Namespace) -> int:
    ssot = load_ssot()
    render_derived(ssot)
    return 0


def cmd_sync(_args: argparse.Namespace) -> int:
    ssot = load_ssot()
    sync_github(ssot)
    return 0


def cmd_check(args: argparse.Namespace) -> int:
    ssot = load_ssot()
    errors = check_derived(ssot)
    if not args.skip_github:
        try:
            errors.extend(check_github(ssot))
        except SystemExit as exc:
            errors.append(str(exc))
    if errors:
        print("Persona SSOT check FAILED:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1
    print("Persona SSOT check OK")
    return 0


def cmd_all(args: argparse.Namespace) -> int:
    rc = cmd_render(args)
    if rc != 0:
        return rc
    return cmd_sync(args)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="command", required=True)
    sub.add_parser("render", help="Regenerate derived docs/rules/template from personas.json")
    sub.add_parser("sync", help="Push Persona options to Planning + Roadmap GitHub fields")
    check_p = sub.add_parser("check", help="Verify derived files (+ GitHub) match SSOT")
    check_p.add_argument(
        "--skip-github",
        action="store_true",
        help="Only verify on-disk generated blocks",
    )
    sub.add_parser("all", help="render then sync")
    return p


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    handlers = {
        "render": cmd_render,
        "sync": cmd_sync,
        "check": cmd_check,
        "all": cmd_all,
    }
    return handlers[args.command](args)


if __name__ == "__main__":
    raise SystemExit(main())
