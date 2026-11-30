#!/usr/bin/env python3
"""Unit tests for Persona resolution and Cursor inject wiring."""

from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path
from unittest import mock

ENGINE_PATH = Path(__file__).resolve().parent / "engine.py"


def _load_engine():
    spec = importlib.util.spec_from_file_location("feature_task_engine_persona", ENGINE_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


engine = _load_engine()


class PersonaHelpersTests(unittest.TestCase):
    def test_persona_field_name_default_and_override(self) -> None:
        self.assertEqual(engine.persona_field_name({}), "Persona")
        self.assertEqual(engine.persona_field_name({"projectPersonaFieldName": " Role "}), "Role")
        self.assertEqual(engine.persona_field_name({"projectPersonaFieldName": "   "}), "Persona")

    def test_format_persona_label(self) -> None:
        self.assertEqual(engine.format_persona_label(None), "(unset)")
        self.assertEqual(engine.format_persona_label([]), "(unset)")
        self.assertEqual(engine.format_persona_label(["", "  "]), "(unset)")
        self.assertEqual(
            engine.format_persona_label(["Tournament director", "Scoring judge"]),
            "Tournament director, Scoring judge",
        )


class FetchProjectItemPersonaTests(unittest.TestCase):
    def test_multi_select_and_single_select(self) -> None:
        multi = {
            "data": {
                "node": {
                    "fieldValues": {
                        "nodes": [
                            {
                                "field": {"name": "Status"},
                                "name": "Todo",
                            },
                            {
                                "field": {"name": "Persona"},
                                "options": [
                                    {"name": "Tournament director"},
                                    {"name": "Coach"},
                                    {"name": ""},
                                ],
                            },
                        ]
                    }
                }
            }
        }
        with mock.patch.object(engine, "gh_graphql", return_value=multi):
            self.assertEqual(
                engine.fetch_project_item_persona("item", "Persona"),
                ["Tournament director", "Coach"],
            )
        single = {
            "data": {
                "node": {
                    "fieldValues": {
                        "nodes": [
                            {"field": {"name": "Persona"}, "name": "Scoring judge"},
                        ]
                    }
                }
            }
        }
        with mock.patch.object(engine, "gh_graphql", return_value=single):
            self.assertEqual(
                engine.fetch_project_item_persona("item", "persona"),
                ["Scoring judge"],
            )

    def test_missing_or_bad_payload(self) -> None:
        with mock.patch.object(engine, "gh_graphql", return_value={"data": {}}):
            self.assertEqual(engine.fetch_project_item_persona("item", "Persona"), [])
        with mock.patch.object(
            engine,
            "gh_graphql",
            return_value={"data": {"node": {"fieldValues": {"nodes": [None, {"field": {}}]}}}},
        ):
            self.assertEqual(engine.fetch_project_item_persona("item", "Persona"), [])


class FetchIssuePersonaTests(unittest.TestCase):
    def test_skips_without_project_or_issue(self) -> None:
        self.assertEqual(engine.fetch_issue_persona(1, {"projectTitle": None}), [])
        with mock.patch.object(engine, "resolve_project_v2", return_value=None):
            self.assertEqual(engine.fetch_issue_persona(1, {"projectTitle": "JudoSphere Planning"}), [])
        with mock.patch.object(engine, "resolve_project_v2", return_value={"id": "proj"}):
            with mock.patch.object(engine, "fetch_issue_node_id", return_value=None):
                self.assertEqual(
                    engine.fetch_issue_persona(1, {"projectTitle": "JudoSphere Planning"}),
                    [],
                )

    def test_reads_planning_item(self) -> None:
        cfg = {"projectTitle": "JudoSphere Planning", "projectPersonaFieldName": "Persona"}
        with mock.patch.object(engine, "resolve_project_v2", return_value={"id": "proj"}):
            with mock.patch.object(engine, "fetch_issue_node_id", return_value="issue"):
                with mock.patch.object(
                    engine,
                    "fetch_issue_project_items",
                    return_value=[
                        {"id": "other", "project": {"id": "x"}},
                        {"id": "plan", "project": {"id": "proj"}},
                    ],
                ):
                    with mock.patch.object(
                        engine,
                        "fetch_project_item_persona",
                        return_value=["Tournament director"],
                    ) as fetch:
                        self.assertEqual(engine.fetch_issue_persona(11, cfg), ["Tournament director"])
                        fetch.assert_called_once_with("plan", "Persona")

    def test_no_planning_item_and_fetch_exception(self) -> None:
        cfg = {"projectTitle": "JudoSphere Planning"}
        with mock.patch.object(engine, "resolve_project_v2", return_value={"id": "proj"}):
            with mock.patch.object(engine, "fetch_issue_node_id", return_value="issue"):
                with mock.patch.object(engine, "fetch_issue_project_items", return_value=[]):
                    self.assertEqual(engine.fetch_issue_persona(11, cfg), [])
                with mock.patch.object(
                    engine,
                    "fetch_issue_project_items",
                    return_value=[{"id": "plan", "project": {"id": "proj"}}],
                ):
                    with mock.patch.object(
                        engine,
                        "fetch_project_item_persona",
                        side_effect=RuntimeError("boom"),
                    ):
                        self.assertEqual(engine.fetch_issue_persona(11, cfg), [])


class ResolveWorkflowPersonaTests(unittest.TestCase):
    def test_feature_then_task_override(self) -> None:
        with mock.patch.object(
            engine,
            "fetch_issue_persona",
            side_effect=[["Tournament director"], ["Scoring judge"]],
        ):
            result = engine.resolve_workflow_persona(124, 130, {})
        self.assertEqual(result["source"], "task")
        self.assertEqual(result["personas"], ["Scoring judge"])
        self.assertEqual(result["label"], "Scoring judge")
        self.assertEqual(result["featurePersonas"], ["Tournament director"])

    def test_feature_when_task_unset(self) -> None:
        with mock.patch.object(
            engine,
            "fetch_issue_persona",
            side_effect=[["Coach"], []],
        ):
            result = engine.resolve_workflow_persona(124, 130, {})
        self.assertEqual(result["source"], "feature")
        self.assertEqual(result["personas"], ["Coach"])

    def test_unset(self) -> None:
        with mock.patch.object(engine, "fetch_issue_persona", return_value=[]):
            result = engine.resolve_workflow_persona(124, None, {})
        self.assertEqual(result["source"], "unset")
        self.assertEqual(result["label"], "(unset)")


class InjectWiringTests(unittest.TestCase):
    def test_next_context_includes_persona_line(self) -> None:
        with mock.patch.object(engine, "current_branch", return_value="feature/124-github-persona"):
            with mock.patch.object(engine, "resolve_feature_number", return_value=124):
                with mock.patch.object(
                    engine,
                    "fetch_feature_tasks",
                    return_value=[
                        {
                            "number": 130,
                            "title": "Task: Inject",
                            "state": "OPEN",
                            "url": "https://example/130",
                        }
                    ],
                ):
                    with mock.patch.object(
                        engine,
                        "resolve_workflow_persona",
                        return_value={
                            "label": "Tournament director",
                            "source": "feature",
                            "personas": ["Tournament director"],
                        },
                    ):
                        with mock.patch.object(engine, "persona_field_name", return_value="Persona"):
                            with mock.patch.object(engine, "load_state", return_value={}):
                                with mock.patch.object(engine, "save_state"):
                                    text = engine.build_next_task_context(124)
        self.assertIn("Persona: **Tournament director**", text)
        self.assertIn("(from feature; field `Persona`)", text)

    def test_orientation_includes_persona_line(self) -> None:
        with mock.patch.object(engine, "fetch_feature_tasks", return_value=[]):
            with mock.patch.object(
                engine,
                "fetch_issue_fields",
                return_value={"title": "Feature X", "body": "", "url": ""},
            ):
                with mock.patch.object(
                    engine,
                    "resolve_workflow_persona",
                    return_value={"label": "(unset)", "source": "unset", "personas": []},
                ):
                    with mock.patch.object(engine, "persona_field_name", return_value="Persona"):
                        text = engine.build_feature_orientation_briefing(124, tasks=[])
        self.assertIn("- Persona: **(unset)** (from unset; field `Persona`)", text)


if __name__ == "__main__":
    unittest.main()
