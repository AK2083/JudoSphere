"""Prime Planning (+ Roadmap for Feature/Bug) fields when Feature Tasks are created.

Agent-supplied: Size, Estimate (hours), Severity, Persona(s).
Engine-computed: Iteration / Quarter (current), Start date (today), Target date
(from estimate with workday end hour; weekends optional), Team on Roadmap.
Priority stays empty (never written).
"""

from __future__ import annotations

import argparse
import json
from datetime import date, datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

import engine

DEFAULT_PRIME: dict[str, Any] = {
    "enabled": True,
    "teamName": "Strawhead Pirates",
    "workdayStartHour": 9,
    "workdayEndHour": 22,
    "includeWeekends": False,
    "timezone": "Europe/Berlin",
    "leavePriorityEmpty": True,
}


def prime_settings(cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    """Merge config `primeFeatureFields` over defaults."""
    cfg = cfg or engine.load_config()
    settings = dict(DEFAULT_PRIME)
    raw = cfg.get("primeFeatureFields")
    if isinstance(raw, dict):
        for key, value in raw.items():
            if str(key).startswith("_"):
                continue
            settings[key] = value
    return settings


def resolve_timezone(settings: dict[str, Any]) -> ZoneInfo | timezone:
    name = str(settings.get("timezone") or "Europe/Berlin").strip() or "Europe/Berlin"
    try:
        return ZoneInfo(name)
    except Exception:  # noqa: BLE001 — fall back if tzdata missing
        return timezone.utc


def local_now(settings: dict[str, Any] | None = None, *, now: datetime | None = None) -> datetime:
    settings = settings or prime_settings()
    tz = resolve_timezone(settings)
    if now is None:
        return datetime.now(tz=tz)
    if now.tzinfo is None:
        return now.replace(tzinfo=tz)
    return now.astimezone(tz)


def is_workday(day: date, *, include_weekends: bool) -> bool:
    if include_weekends:
        return True
    return day.weekday() < 5  # Mon–Fri


def compute_target_date(
    estimate_hours: float,
    *,
    settings: dict[str, Any] | None = None,
    now: datetime | None = None,
) -> date:
    """Calendar date when `estimate_hours` of work fit before workdayEndHour.

    Counts remaining hours today from `now` until end hour, then subsequent
    workdays from workdayStartHour→workdayEndHour. Weekends skipped unless
    `includeWeekends` is true. Sub-hour estimates still land on today when
    enough time remains before the end hour.
    """
    settings = settings or prime_settings()
    if estimate_hours <= 0:
        return local_now(settings, now=now).date()

    start_hour = int(settings.get("workdayStartHour") or 9)
    end_hour = int(settings.get("workdayEndHour") or 22)
    if end_hour <= start_hour:
        end_hour = start_hour + 1
    include_weekends = bool(settings.get("includeWeekends"))

    cursor = local_now(settings, now=now)
    remaining = float(estimate_hours)
    # Hard cap to avoid infinite loops on bad configs.
    for _ in range(366):
        day = cursor.date()
        if not is_workday(day, include_weekends=include_weekends):
            cursor = datetime(
                day.year, day.month, day.day, start_hour, 0, 0, tzinfo=cursor.tzinfo
            ) + timedelta(days=1)
            continue

        day_start = datetime(day.year, day.month, day.day, start_hour, 0, 0, tzinfo=cursor.tzinfo)
        day_end = datetime(day.year, day.month, day.day, end_hour, 0, 0, tzinfo=cursor.tzinfo)
        effective_start = max(cursor, day_start)
        if effective_start >= day_end:
            cursor = day_start + timedelta(days=1)
            continue

        available = (day_end - effective_start).total_seconds() / 3600.0
        if remaining <= available + 1e-9:
            return day
        remaining -= available
        cursor = day_start + timedelta(days=1)

    return cursor.date()


def find_current_iteration(
    iterations: list[dict[str, Any]],
    *,
    on: date | None = None,
) -> dict[str, Any] | None:
    """Pick the iteration whose [startDate, startDate+duration) contains `on`."""
    on = on or date.today()
    best: dict[str, Any] | None = None
    for raw in iterations or []:
        if not isinstance(raw, dict):
            continue
        start_raw = str(raw.get("startDate") or "").strip()
        if not start_raw:
            continue
        try:
            start = date.fromisoformat(start_raw[:10])
            duration = int(raw.get("duration") or 0)
        except ValueError:
            continue
        if duration <= 0:
            continue
        end = start + timedelta(days=duration)
        if start <= on < end:
            best = raw
            break
    return best


def suggest_size_from_estimate(estimate_hours: float) -> str:
    """Heuristic Size for agent guidance (aggressive AI-paced hours).

    Buckets assume Cursor-assisted delivery at roughly half a prior
    “AI-assisted human” estimate — keep Feature `--estimate` lean.
    """
    hours = max(0.0, float(estimate_hours))
    if hours <= 1:
        return "XS"
    if hours <= 2:
        return "S"
    if hours <= 4:
        return "M"
    if hours <= 8:
        return "L"
    return "XL"


def resolve_project_by_title(title: str, cfg: dict[str, Any] | None = None) -> dict[str, Any] | None:
    """Resolve any Projects V2 board by title (user + repository scopes)."""
    cfg = cfg or engine.load_config()
    wanted = str(title or "").strip()
    if not wanted:
        return None
    try:
        owner, name = engine.owner_repo(cfg).split("/", 1)
    except RuntimeError as exc:
        engine.log(str(exc))
        return None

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
    engine.log(f"project not found for title={wanted!r}")
    return None


def fetch_project_fields(project_id: str) -> dict[str, dict[str, Any]]:
    """Map field name → field node (single-select / iteration / number / date / multi-select)."""
    data = engine.gh_graphql(
        """
        query($id:ID!) {
          node(id:$id) {
            ... on ProjectV2 {
              fields(first:50) {
                nodes {
                  __typename
                  ... on ProjectV2FieldCommon { id name dataType }
                  ... on ProjectV2SingleSelectField {
                    id name dataType
                    options { id name }
                  }
                  ... on ProjectV2IterationField {
                    id name dataType
                    configuration {
                      iterations { id title startDate duration }
                      completedIterations { id title startDate duration }
                    }
                  }
                  ... on ProjectV2MultiSelectField {
                    id name dataType
                    multiSelectOptions { id name }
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
        nodes = data["data"]["node"]["fields"]["nodes"]
    except (KeyError, TypeError):
        return {}
    out: dict[str, dict[str, Any]] = {}
    for node in nodes or []:
        if not isinstance(node, dict) or not node.get("name"):
            continue
        out[str(node["name"])] = node
    return out


def option_id_by_name(field: dict[str, Any], option_name: str) -> str | None:
    wanted = option_name.casefold()
    options = field.get("options") or field.get("multiSelectOptions") or []
    for option in options:
        if str((option or {}).get("name") or "").casefold() == wanted:
            return str(option.get("id"))
    return None


def update_item_field_value(
    *,
    project_id: str,
    item_id: str,
    field_id: str,
    value: dict[str, Any],
) -> dict[str, Any]:
    data = engine.gh_graphql(
        """
        mutation($project:ID!, $item:ID!, $field:ID!, $value:ProjectV2FieldValue!) {
          updateProjectV2ItemFieldValue(
            input:{ projectId:$project, itemId:$item, fieldId:$field, value:$value }
          ) {
            projectV2Item { id }
          }
        }
        """,
        {
            "project": project_id,
            "item": item_id,
            "field": field_id,
            "value": value,
        },
    )
    return data


def clear_item_field_value(
    *,
    project_id: str,
    item_id: str,
    field_id: str,
) -> dict[str, Any]:
    return engine.gh_graphql(
        """
        mutation($project:ID!, $item:ID!, $field:ID!) {
          clearProjectV2ItemFieldValue(
            input:{ projectId:$project, itemId:$item, fieldId:$field }
          ) {
            projectV2Item { id }
          }
        }
        """,
        {"project": project_id, "item": item_id, "field": field_id},
    )


def _set_single_select(
    project_id: str, item_id: str, field: dict[str, Any] | None, option_name: str | None
) -> dict[str, Any]:
    if not field or not option_name:
        return {"skipped": "missing-field-or-value"}
    option_id = option_id_by_name(field, option_name)
    if not option_id:
        return {"ok": False, "error": f"option-not-found:{option_name}"}
    data = update_item_field_value(
        project_id=project_id,
        item_id=item_id,
        field_id=str(field["id"]),
        value={"singleSelectOptionId": option_id},
    )
    if data.get("errors"):
        return {"ok": False, "error": data["errors"]}
    return {"ok": True, "value": option_name}


def _set_number(
    project_id: str, item_id: str, field: dict[str, Any] | None, number: float | None
) -> dict[str, Any]:
    if not field or number is None:
        return {"skipped": "missing-field-or-value"}
    data = update_item_field_value(
        project_id=project_id,
        item_id=item_id,
        field_id=str(field["id"]),
        value={"number": float(number)},
    )
    if data.get("errors"):
        return {"ok": False, "error": data["errors"]}
    return {"ok": True, "value": float(number)}


def _set_date(
    project_id: str, item_id: str, field: dict[str, Any] | None, day: date | None
) -> dict[str, Any]:
    if not field or day is None:
        return {"skipped": "missing-field-or-value"}
    data = update_item_field_value(
        project_id=project_id,
        item_id=item_id,
        field_id=str(field["id"]),
        value={"date": day.isoformat()},
    )
    if data.get("errors"):
        return {"ok": False, "error": data["errors"]}
    return {"ok": True, "value": day.isoformat()}


def _set_iteration(
    project_id: str, item_id: str, field: dict[str, Any] | None, on: date
) -> dict[str, Any]:
    if not field:
        return {"skipped": "missing-field"}
    config = field.get("configuration") or {}
    candidates = list(config.get("iterations") or []) + list(config.get("completedIterations") or [])
    current = find_current_iteration(candidates, on=on)
    if not current or not current.get("id"):
        return {"ok": False, "error": "current-iteration-not-found"}
    data = update_item_field_value(
        project_id=project_id,
        item_id=item_id,
        field_id=str(field["id"]),
        value={"iterationId": str(current["id"])},
    )
    if data.get("errors"):
        return {"ok": False, "error": data["errors"]}
    return {
        "ok": True,
        "value": str(current.get("title") or current["id"]),
        "iterationId": str(current["id"]),
    }


def _set_multi_select(
    project_id: str,
    item_id: str,
    field: dict[str, Any] | None,
    option_names: list[str] | None,
) -> dict[str, Any]:
    if not field:
        return {"skipped": "missing-field"}
    if option_names is None:
        return {"skipped": "personas-omitted"}
    ids: list[str] = []
    missing: list[str] = []
    for name in option_names:
        option_id = option_id_by_name(field, name)
        if option_id:
            ids.append(option_id)
        else:
            missing.append(name)
    if missing and not ids:
        return {"ok": False, "error": f"persona-options-not-found:{missing}"}
    data = update_item_field_value(
        project_id=project_id,
        item_id=item_id,
        field_id=str(field["id"]),
        value={"multiSelectOptionIds": ids},
    )
    if data.get("errors"):
        return {"ok": False, "error": data["errors"]}
    return {"ok": True, "value": [n for n in option_names if n not in missing], "missing": missing}


def _clear_field(
    project_id: str, item_id: str, field: dict[str, Any] | None
) -> dict[str, Any]:
    if not field:
        return {"skipped": "missing-field"}
    data = clear_item_field_value(
        project_id=project_id, item_id=item_id, field_id=str(field["id"])
    )
    if data.get("errors"):
        return {"ok": False, "error": data["errors"]}
    return {"ok": True, "cleared": True}


def apply_fields_to_item(
    *,
    project_id: str,
    item_id: str,
    fields: dict[str, dict[str, Any]],
    size: str | None,
    estimate: float | None,
    severity: str | None,
    personas: list[str] | None,
    start: date,
    target: date,
    team_name: str | None,
    set_iteration: bool,
    set_quarter: bool,
    set_team: bool,
    clear_priority: bool = False,
) -> dict[str, Any]:
    applied: dict[str, Any] = {}
    if clear_priority:
        applied["Priority"] = _clear_field(project_id, item_id, fields.get("Priority"))
    if size:
        applied["Size"] = _set_single_select(project_id, item_id, fields.get("Size"), size)
    if estimate is not None:
        applied["Estimate"] = _set_number(project_id, item_id, fields.get("Estimate"), estimate)
    if severity:
        applied["Severity"] = _set_single_select(
            project_id, item_id, fields.get("Severity"), severity
        )
    applied["Start date"] = _set_date(project_id, item_id, fields.get("Start date"), start)
    applied["Target date"] = _set_date(project_id, item_id, fields.get("Target date"), target)
    if set_iteration:
        applied["Iteration"] = _set_iteration(project_id, item_id, fields.get("Iteration"), start)
    if set_quarter:
        applied["Quarter"] = _set_iteration(project_id, item_id, fields.get("Quarter"), start)
    if set_team and team_name:
        applied["Team"] = _set_single_select(project_id, item_id, fields.get("Team"), team_name)
    persona_field = fields.get("Persona") or fields.get(engine.persona_field_name())
    if personas is not None:
        applied["Persona"] = _set_multi_select(project_id, item_id, persona_field, personas)
    return applied


def prime_feature_fields(
    issue_number: int,
    *,
    size: str | None,
    estimate: float | None,
    severity: str | None,
    personas: list[str] | None = None,
    include_weekends: bool | None = None,
    cfg: dict[str, Any] | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Fill Planning (+ Roadmap when Feature/Bug) fields on the parent Feature issue."""
    cfg = cfg or engine.load_config()
    settings = prime_settings(cfg)
    result: dict[str, Any] = {
        "issue": int(issue_number),
        "ok": False,
        "planning": None,
        "roadmap": None,
    }
    if not settings.get("enabled", True):
        result["skipped"] = "prime-disabled"
        return result
    if not cfg.get("projectTitle"):
        result["skipped"] = "project-unconfigured"
        return result

    if include_weekends is not None:
        settings = dict(settings)
        settings["includeWeekends"] = bool(include_weekends)

    membership = engine.ensure_task_projects(int(issue_number), cfg)
    if not membership.get("ok"):
        result["error"] = membership.get("error") or membership.get("skipped") or "project-item-missing"
        result["membership"] = membership
        return result

    planning_item_id = membership.get("planningItemId")
    planning = engine.resolve_project_v2(cfg)
    if not planning or not planning_item_id:
        result["error"] = "planning-project-missing"
        return result

    now_local = local_now(settings, now=now)
    start = now_local.date()
    hours = float(estimate) if estimate is not None else 0.0
    target = compute_target_date(hours, settings=settings, now=now_local)
    team_name = str(settings.get("teamName") or "Strawhead Pirates").strip()

    planning_fields = fetch_project_fields(str(planning["id"]))
    clear_priority = bool(settings.get("leavePriorityEmpty", True))
    planning_applied = apply_fields_to_item(
        project_id=str(planning["id"]),
        item_id=str(planning_item_id),
        fields=planning_fields,
        size=size,
        estimate=estimate,
        severity=severity,
        personas=personas,
        start=start,
        target=target,
        team_name=None,
        set_iteration=True,
        set_quarter=False,
        set_team=False,
        clear_priority=clear_priority,
    )
    result["planning"] = {
        "projectId": str(planning["id"]),
        "itemId": str(planning_item_id),
        "startDate": start.isoformat(),
        "targetDate": target.isoformat(),
        "fields": planning_applied,
        "priority": "cleared" if clear_priority else "unchanged",
    }

    roadmap_results: list[dict[str, Any]] = []
    if membership.get("roadmapAllowed"):
        issue_id = engine.fetch_issue_node_id(int(issue_number), cfg)
        items = engine.fetch_issue_project_items(issue_id) if issue_id else []
        deny = {title.casefold() for title in engine.roadmap_project_titles(cfg)}
        for item in items:
            project_meta = item.get("project") or {}
            title = str(project_meta.get("title") or "")
            if title.casefold() not in deny:
                continue
            project_id = str(project_meta.get("id") or "")
            item_id = str(item.get("id") or "")
            if not project_id or not item_id:
                continue
            fields = fetch_project_fields(project_id)
            applied = apply_fields_to_item(
                project_id=project_id,
                item_id=item_id,
                fields=fields,
                size=None,
                estimate=None,
                severity=None,
                personas=personas,
                start=start,
                target=target,
                team_name=team_name,
                set_iteration=False,
                set_quarter=True,
                set_team=True,
            )
            roadmap_results.append(
                {
                    "title": title,
                    "projectId": project_id,
                    "itemId": item_id,
                    "fields": applied,
                }
            )
    result["roadmap"] = roadmap_results
    result["ok"] = True
    result["suggestedSize"] = suggest_size_from_estimate(hours) if estimate is not None else None
    engine.log(
        f"Primed Feature #{issue_number} planning fields "
        f"(size={size!r} estimate={estimate!r} severity={severity!r} "
        f"start={start.isoformat()} target={target.isoformat()})"
    )
    return result


def parse_prime_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="prime-feature-fields")
    parser.add_argument("issue", type=int, help="Feature (or Bug) issue number")
    parser.add_argument("--size", choices=["XS", "S", "M", "L", "XL"], default=None)
    parser.add_argument("--estimate", type=float, default=None, help="Estimate in hours")
    parser.add_argument(
        "--severity",
        choices=["Low", "Medium", "High", "Critical"],
        default=None,
    )
    parser.add_argument(
        "--persona",
        action="append",
        default=None,
        dest="personas",
        help="Persona option name (repeatable). Omit to leave Persona unchanged.",
    )
    parser.add_argument(
        "--clear-personas",
        action="store_true",
        help="Clear Persona multi-select (empty list).",
    )
    parser.add_argument(
        "--include-weekends",
        action="store_true",
        default=None,
        help="Count Saturday/Sunday toward Target date capacity.",
    )
    return parser.parse_args(argv)


def run_cli(argv: list[str]) -> int:
    args = parse_prime_args(argv)
    personas: list[str] | None
    if args.clear_personas:
        personas = []
    elif args.personas is not None:
        personas = list(args.personas)
    else:
        personas = None

    if args.estimate is not None and args.size is None:
        args.size = suggest_size_from_estimate(args.estimate)

    result = prime_feature_fields(
        int(args.issue),
        size=args.size,
        estimate=args.estimate,
        severity=args.severity,
        personas=personas,
        include_weekends=args.include_weekends,
    )
    print(json.dumps(result, indent=2))
    return 0 if result.get("ok") or result.get("skipped") else 1
