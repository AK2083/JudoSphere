"""Unit tests for Persona SSOT render / option merge (no live GitHub)."""
from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import sync_personas


class MergeOptionInputsTests(unittest.TestCase):
    def test_preserves_ids_by_name(self) -> None:
        desired = [
            {"name": "A", "description": "da", "color": "BLUE"},
            {"name": "B", "description": "db", "color": "RED"},
        ]
        existing = [
            {"id": "1", "name": "B", "description": "old"},
            {"id": "2", "name": "A", "description": "old"},
        ]
        merged = sync_personas.merge_option_inputs(desired, existing)
        self.assertEqual(
            merged,
            [
                {"name": "A", "description": "da", "color": "BLUE", "id": "2"},
                {"name": "B", "description": "db", "color": "RED", "id": "1"},
            ],
        )

    def test_reuses_leftover_ids_for_renames(self) -> None:
        desired = [
            {"name": "New A", "description": "da", "color": "BLUE"},
            {"name": "New B", "description": "db", "color": "GREEN"},
        ]
        existing = [
            {"id": "old-a", "name": "Old A"},
            {"id": "old-b", "name": "Old B"},
        ]
        merged = sync_personas.merge_option_inputs(desired, existing)
        self.assertEqual(merged[0]["id"], "old-a")
        self.assertEqual(merged[1]["id"], "old-b")
        self.assertEqual(merged[0]["name"], "New A")

    def test_new_options_without_existing_have_no_id(self) -> None:
        desired = [{"name": "Only", "description": "d", "color": "GRAY"}]
        merged = sync_personas.merge_option_inputs(desired, [])
        self.assertEqual(merged, [{"name": "Only", "description": "d", "color": "GRAY"}])


class RenderHelpersTests(unittest.TestCase):
    def test_replace_generated_block(self) -> None:
        text = "before\n<!-- personas:generated:start -->\nold\n<!-- personas:generated:end -->\nafter\n"
        out = sync_personas.replace_generated_block(text, "new body", path=Path("x.md"))
        self.assertIn("<!-- personas:generated:start -->\nnew body\n<!-- personas:generated:end -->", out)
        self.assertTrue(out.startswith("before\n"))
        self.assertTrue(out.endswith("after\n"))

    def test_replace_requires_markers(self) -> None:
        with self.assertRaises(SystemExit):
            sync_personas.replace_generated_block("no markers", "x", path=Path("x.md"))

    def test_render_tables_include_all_names(self) -> None:
        personas = [
            {
                "name": "Tournament director",
                "summary": "Runs host",
                "surface": "host",
                "constraints": "privileged",
            },
            {
                "name": "Scoring judge",
                "summary": "Scores",
                "surface": "LAN",
                "constraints": "no secrets",
            },
        ]
        decisions = sync_personas.render_persona_decisions_table(personas)
        readme = sync_personas.render_readme_table(personas)
        line = sync_personas.render_feature_template_options_line(personas)
        self.assertIn("**Tournament director**", decisions)
        self.assertIn("| Tournament director | Runs host |", readme)
        self.assertEqual(
            line,
            "        Persona options: Tournament director, Scoring judge.",
        )


class LoadSsotTests(unittest.TestCase):
    def test_load_real_ssot(self) -> None:
        data = sync_personas.load_ssot()
        names = [p["name"] for p in data["personas"]]
        self.assertEqual(names[0], "Maintainer")
        self.assertIn("Tournament director", names)
        self.assertIn("Scoring judge", names)
        self.assertEqual(len(names), 11)

    def test_rejects_missing_keys(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "bad.json"
            path.write_text(json.dumps({"personas": [{"name": "X"}]}), encoding="utf-8")
            with self.assertRaises(SystemExit):
                sync_personas.load_ssot(path)


class CheckDerivedTests(unittest.TestCase):
    def test_check_derived_ok_after_render(self) -> None:
        ssot = sync_personas.load_ssot()
        # Ensure markers exist and content matches (repo should already be rendered).
        errors = sync_personas.check_derived(ssot)
        self.assertEqual(errors, [])

    def test_cmd_check_skip_github(self) -> None:
        rc = sync_personas.main(["check", "--skip-github"])
        self.assertEqual(rc, 0)


class GithubOptionSpecsTests(unittest.TestCase):
    def test_specs_shape(self) -> None:
        ssot = sync_personas.load_ssot()
        specs = sync_personas.github_option_specs(ssot)
        self.assertEqual(len(specs), 11)
        self.assertEqual(
            set(specs[0]),
            {"name", "description", "color"},
        )


class SyncProjectFieldTests(unittest.TestCase):
    def test_sync_rejects_non_multi_select(self) -> None:
        with mock.patch.object(
            sync_personas,
            "fetch_persona_field",
            return_value={"id": "f", "dataType": "SINGLE_SELECT", "options": []},
        ):
            with self.assertRaises(SystemExit) as ctx:
                sync_personas.sync_project_persona_field(
                    {"id": "p", "title": "Board"},
                    field_name="Persona",
                    desired=[{"name": "A", "description": "d", "color": "BLUE"}],
                )
        self.assertIn("MULTI_SELECT", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
