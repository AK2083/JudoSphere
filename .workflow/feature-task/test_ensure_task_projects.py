#!/usr/bin/env python3
"""Unit tests for issue project membership (Planning + Roadmap Feature/Bug only)."""

from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path
from typing import Any
from unittest import mock

ENGINE_PATH = Path(__file__).resolve().parent / "engine.py"


def _load_engine():
    spec = importlib.util.spec_from_file_location("feature_task_engine", ENGINE_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


engine = _load_engine()


class RoadmapConfigTests(unittest.TestCase):
    def test_defaults(self) -> None:
        cfg = {"projectTitle": "JudoSphere Planning"}
        self.assertEqual(engine.roadmap_project_titles(cfg), ["JudoSphere Roadmap 2027"])
        self.assertEqual(engine.roadmap_allowed_issue_types(cfg), ["Feature", "Bug"])
        self.assertEqual(engine.task_project_deny_titles(cfg), ["JudoSphere Roadmap 2027"])

    def test_roadmap_titles_and_legacy_alias(self) -> None:
        self.assertEqual(
            engine.roadmap_project_titles({"roadmapProjectTitles": " Roadmap X "}),
            ["Roadmap X"],
        )
        self.assertEqual(
            engine.roadmap_project_titles({"taskProjectDenyTitles": ["A", "", " B "]}),
            ["A", "B"],
        )
        self.assertEqual(engine.roadmap_project_titles({"roadmapProjectTitles": ""}), [])
        self.assertEqual(engine.roadmap_project_titles({"taskProjectDenyTitles": ""}), [])

    def test_allowed_types_list(self) -> None:
        self.assertEqual(
            engine.roadmap_allowed_issue_types({"roadmapAllowedIssueTypes": ["Feature"]}),
            ["Feature"],
        )


class IssueAllowedOnRoadmapTests(unittest.TestCase):
    def test_feature_and_bug_by_type(self) -> None:
        self.assertTrue(engine.issue_allowed_on_roadmap("Feature", "Anything", {}))
        self.assertTrue(engine.issue_allowed_on_roadmap("Bug", "Anything", {}))
        self.assertTrue(engine.issue_allowed_on_roadmap("feature", "Anything", {}))

    def test_feature_and_bug_by_title_prefix(self) -> None:
        self.assertTrue(engine.issue_allowed_on_roadmap(None, "Feature: foo", {}))
        self.assertTrue(engine.issue_allowed_on_roadmap("", "Bug: bar", {}))

    def test_other_templates_denied(self) -> None:
        for title in ("Task: x", "Spike: x", "Workflow: x", "Refactor: x"):
            self.assertFalse(engine.issue_allowed_on_roadmap(None, title, {}))
        self.assertFalse(engine.issue_allowed_on_roadmap("Task", "Task: x", {}))


class EnsureTaskProjectsTests(unittest.TestCase):
    def test_skipped_without_project_title(self) -> None:
        result = engine.ensure_task_projects(128, {"projectTitle": None})
        self.assertEqual(result["skipped"], "project-unconfigured")
        self.assertFalse(result["ok"])

    def test_project_not_found(self) -> None:
        with mock.patch.object(engine, "resolve_project_v2", return_value=None):
            result = engine.ensure_task_projects(128, {"projectTitle": "JudoSphere Planning"})
        self.assertEqual(result["error"], "project-not-found")

    def test_issue_not_found(self) -> None:
        with mock.patch.object(engine, "resolve_project_v2", return_value={"id": "proj"}):
            with mock.patch.object(engine, "fetch_issue_node_id", return_value=None):
                result = engine.ensure_task_projects(128, {"projectTitle": "JudoSphere Planning"})
        self.assertEqual(result["error"], "issue-not-found")

    def test_project_item_missing(self) -> None:
        with mock.patch.object(engine, "resolve_project_v2", return_value={"id": "proj"}):
            with mock.patch.object(engine, "fetch_issue_node_id", return_value="issue"):
                with mock.patch.object(engine, "fetch_issue_type_and_title", return_value=("Task", "Task: x")):
                    with mock.patch.object(engine, "ensure_project_item", return_value=None):
                        result = engine.ensure_task_projects(128, {"projectTitle": "JudoSphere Planning"})
        self.assertEqual(result["error"], "project-item-missing")

    def test_feature_keeps_roadmap(self) -> None:
        cfg = {
            "projectTitle": "JudoSphere Planning",
            "roadmapProjectTitles": ["JudoSphere Roadmap 2027"],
            "roadmapAllowedIssueTypes": ["Feature", "Bug"],
        }
        with mock.patch.object(engine, "resolve_project_v2", return_value={"id": "proj"}):
            with mock.patch.object(engine, "fetch_issue_node_id", return_value="issue"):
                with mock.patch.object(engine, "fetch_issue_type_and_title", return_value=("Feature", "Feature: x")):
                    with mock.patch.object(engine, "ensure_project_item", return_value="plan-item"):
                        with mock.patch.object(engine, "delete_project_v2_item") as delete:
                            result = engine.ensure_task_projects(11, cfg)
        self.assertTrue(result["ok"])
        self.assertTrue(result["roadmapAllowed"])
        self.assertEqual(result["removed"], [])
        delete.assert_not_called()

    def test_task_strips_roadmap_keeps_other_boards(self) -> None:
        items = [
            {"id": "plan-item", "project": {"id": "proj", "title": "JudoSphere Planning"}},
            {"id": "road-item", "project": {"id": "road", "title": "JudoSphere Roadmap 2027"}},
            {"id": "other-item", "project": {"id": "other", "title": "Some Other Board"}},
            {"id": "", "project": {"id": "bad", "title": "JudoSphere Roadmap 2027"}},
        ]
        cfg = {
            "projectTitle": "JudoSphere Planning",
            "roadmapProjectTitles": ["JudoSphere Roadmap 2027"],
        }
        with mock.patch.object(engine, "resolve_project_v2", return_value={"id": "proj"}):
            with mock.patch.object(engine, "fetch_issue_node_id", return_value="issue"):
                with mock.patch.object(engine, "fetch_issue_type_and_title", return_value=("Task", "Task: x")):
                    with mock.patch.object(engine, "ensure_project_item", return_value="plan-item"):
                        with mock.patch.object(engine, "fetch_issue_project_items", return_value=items):
                            with mock.patch.object(engine, "delete_project_v2_item", return_value=True) as delete:
                                result = engine.ensure_task_projects(128, cfg)
        self.assertTrue(result["ok"])
        self.assertFalse(result["roadmapAllowed"])
        self.assertEqual(result["planningItemId"], "plan-item")
        self.assertEqual(
            result["removed"],
            [{"projectId": "road", "itemId": "road-item", "title": "JudoSphere Roadmap 2027"}],
        )
        delete.assert_called_once_with("road", "road-item")

    def test_workflow_title_without_type_strips_roadmap(self) -> None:
        items = [
            {"id": "plan-item", "project": {"id": "proj", "title": "JudoSphere Planning"}},
            {"id": "road-item", "project": {"id": "road", "title": "JudoSphere Roadmap 2027"}},
        ]
        cfg = {"projectTitle": "JudoSphere Planning"}
        with mock.patch.object(engine, "resolve_project_v2", return_value={"id": "proj"}):
            with mock.patch.object(engine, "fetch_issue_node_id", return_value="issue"):
                with mock.patch.object(
                    engine,
                    "fetch_issue_type_and_title",
                    return_value=(None, "Workflow: Persona"),
                ):
                    with mock.patch.object(engine, "ensure_project_item", return_value="plan-item"):
                        with mock.patch.object(engine, "fetch_issue_project_items", return_value=items):
                            with mock.patch.object(engine, "delete_project_v2_item", return_value=True) as delete:
                                result = engine.ensure_task_projects(124, cfg)
        self.assertTrue(result["ok"])
        self.assertFalse(result["roadmapAllowed"])
        delete.assert_called_once_with("road", "road-item")

    def test_delete_failure_does_not_list_removed(self) -> None:
        items = [
            {"id": "plan-item", "project": {"id": "proj", "title": "JudoSphere Planning"}},
            {"id": "road-item", "project": {"id": "road", "title": "JudoSphere Roadmap 2027"}},
        ]
        cfg = {"projectTitle": "JudoSphere Planning"}
        with mock.patch.object(engine, "resolve_project_v2", return_value={"id": "proj"}):
            with mock.patch.object(engine, "fetch_issue_node_id", return_value="issue"):
                with mock.patch.object(engine, "fetch_issue_type_and_title", return_value=("Task", "Task: x")):
                    with mock.patch.object(engine, "ensure_project_item", return_value="plan-item"):
                        with mock.patch.object(engine, "fetch_issue_project_items", return_value=items):
                            with mock.patch.object(engine, "delete_project_v2_item", return_value=False):
                                result = engine.ensure_task_projects(128, cfg)
        self.assertTrue(result["ok"])
        self.assertEqual(result["removed"], [])


class FetchIssueTypeAndTitleTests(unittest.TestCase):
    def test_success_and_empty(self) -> None:
        with mock.patch.object(
            engine,
            "gh_graphql",
            return_value={"data": {"node": {"title": "Task: x", "issueType": {"name": "Task"}}}},
        ):
            self.assertEqual(engine.fetch_issue_type_and_title("id"), ("Task", "Task: x"))
        with mock.patch.object(engine, "gh_graphql", return_value={"data": {}}):
            self.assertEqual(engine.fetch_issue_type_and_title("id"), (None, None))
        with mock.patch.object(
            engine,
            "gh_graphql",
            return_value={"data": {"node": {"title": "Spike: x", "issueType": None}}},
        ):
            self.assertEqual(engine.fetch_issue_type_and_title("id"), (None, "Spike: x"))


class DeleteAndFetchProjectItemTests(unittest.TestCase):
    def test_fetch_issue_project_items_empty_on_bad_payload(self) -> None:
        with mock.patch.object(engine, "gh_graphql", return_value={"data": {}}):
            self.assertEqual(engine.fetch_issue_project_items("issue"), [])

    def test_fetch_issue_project_items_filters_non_dicts(self) -> None:
        payload = {
            "data": {
                "node": {
                    "projectItems": {
                        "nodes": [
                            {"id": "a", "project": {"id": "p", "title": "T"}},
                            None,
                        ]
                    }
                }
            }
        }
        with mock.patch.object(engine, "gh_graphql", return_value=payload):
            items = engine.fetch_issue_project_items("issue")
        self.assertEqual(items, [{"id": "a", "project": {"id": "p", "title": "T"}}])

    def test_ensure_project_item_returns_existing(self) -> None:
        with mock.patch.object(
            engine,
            "fetch_issue_project_items",
            return_value=[{"id": "existing", "project": {"id": "proj"}}],
        ):
            self.assertEqual(engine.ensure_project_item("issue", "proj"), "existing")

    def test_ensure_project_item_adds_when_missing(self) -> None:
        with mock.patch.object(engine, "fetch_issue_project_items", return_value=[]):
            with mock.patch.object(
                engine,
                "gh_graphql",
                return_value={"data": {"addProjectV2ItemById": {"item": {"id": "new"}}}},
            ):
                self.assertEqual(engine.ensure_project_item("issue", "proj"), "new")

    def test_ensure_project_item_add_failure(self) -> None:
        with mock.patch.object(engine, "fetch_issue_project_items", return_value=[]):
            with mock.patch.object(engine, "gh_graphql", return_value={"data": {}}):
                self.assertIsNone(engine.ensure_project_item("issue", "proj"))

    def test_delete_project_v2_item_success_and_failures(self) -> None:
        with mock.patch.object(
            engine,
            "gh_graphql",
            return_value={"data": {"deleteProjectV2Item": {"deletedItemId": "x"}}},
        ):
            self.assertTrue(engine.delete_project_v2_item("p", "i"))
        with mock.patch.object(engine, "gh_graphql", return_value={"errors": [{"message": "nope"}]}):
            self.assertFalse(engine.delete_project_v2_item("p", "i"))
        with mock.patch.object(engine, "gh_graphql", return_value={"data": {}}):
            self.assertFalse(engine.delete_project_v2_item("p", "i"))


class SetProjectItemStatusMembershipTests(unittest.TestCase):
    def test_status_uses_ensure_task_projects(self) -> None:
        cfg: dict[str, Any] = {
            "projectTitle": "JudoSphere Planning",
            "projectStatusFieldName": "Status",
        }
        with mock.patch.object(engine, "resolve_project_v2", return_value={"id": "proj"}):
            with mock.patch.object(
                engine,
                "resolve_project_status_field",
                return_value={"id": "field", "options": [{"id": "opt", "name": "In progress"}]},
            ):
                with mock.patch.object(
                    engine,
                    "ensure_task_projects",
                    return_value={"ok": True, "planningItemId": "plan-item", "removed": []},
                ) as membership:
                    with mock.patch.object(
                        engine,
                        "gh_graphql",
                        return_value={
                            "data": {"updateProjectV2ItemFieldValue": {"projectV2Item": {"id": "plan-item"}}}
                        },
                    ):
                        result = engine.set_project_item_status(128, "In progress", cfg)
        self.assertTrue(result["ok"])
        membership.assert_called_once()
        self.assertEqual(result["membership"]["planningItemId"], "plan-item")

    def test_status_fails_when_membership_fails(self) -> None:
        cfg = {"projectTitle": "JudoSphere Planning", "projectStatusFieldName": "Status"}
        with mock.patch.object(engine, "resolve_project_v2", return_value={"id": "proj"}):
            with mock.patch.object(
                engine,
                "resolve_project_status_field",
                return_value={"id": "field", "options": [{"id": "opt", "name": "In progress"}]},
            ):
                with mock.patch.object(
                    engine,
                    "ensure_task_projects",
                    return_value={"ok": False, "error": "issue-not-found"},
                ):
                    result = engine.set_project_item_status(128, "In progress", cfg)
        self.assertFalse(result["ok"])
        self.assertEqual(result["error"], "issue-not-found")


class MainEnsureTaskProjectsCliTests(unittest.TestCase):
    def test_cli_requires_issue_numbers(self) -> None:
        self.assertEqual(engine.main(["engine.py", "ensure-task-projects"]), 2)

    def test_cli_single_and_batch(self) -> None:
        with mock.patch.object(engine, "ensure_task_projects", return_value={"ok": True, "task": 128}):
            self.assertEqual(engine.main(["engine.py", "ensure-task-projects", "128"]), 0)
        with mock.patch.object(
            engine,
            "ensure_task_projects",
            side_effect=[{"ok": True, "task": 128}, {"ok": True, "task": 129}],
        ):
            self.assertEqual(engine.main(["engine.py", "ensure-task-projects", "128", "129"]), 0)

    def test_cli_failure(self) -> None:
        with mock.patch.object(engine, "ensure_task_projects", return_value={"ok": False, "error": "x"}):
            self.assertEqual(engine.main(["engine.py", "ensure-task-projects", "128"]), 1)


if __name__ == "__main__":
    unittest.main()
