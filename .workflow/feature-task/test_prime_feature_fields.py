"""Unit tests for Feature Planning/Roadmap field priming (no live GitHub)."""

from __future__ import annotations

import importlib.util
import sys
import unittest
from datetime import date, datetime
from pathlib import Path
from unittest import mock
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent


def _load(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


# Load engine under the name `engine` so prime_feature_fields can import it.
sys.path.insert(0, str(ROOT))
engine = _load("engine", ROOT / "engine.py")
prime = _load("prime_feature_fields", ROOT / "prime_feature_fields.py")


class ComputeTargetDateTests(unittest.TestCase):
    def setUp(self) -> None:
        self.settings = {
            "workdayStartHour": 9,
            "workdayEndHour": 22,
            "includeWeekends": False,
            "timezone": "Europe/Berlin",
        }
        self.tz = ZoneInfo("Europe/Berlin")

    def test_zero_estimate_is_today(self) -> None:
        now = datetime(2026, 12, 8, 15, 0, tzinfo=self.tz)  # Tuesday
        self.assertEqual(
            prime.compute_target_date(0, settings=self.settings, now=now),
            date(2026, 12, 8),
        )

    def test_fits_same_evening(self) -> None:
        now = datetime(2026, 12, 8, 18, 0, tzinfo=self.tz)
        self.assertEqual(
            prime.compute_target_date(3, settings=self.settings, now=now),
            date(2026, 12, 8),
        )

    def test_spills_to_next_workday_after_22(self) -> None:
        now = datetime(2026, 12, 8, 21, 0, tzinfo=self.tz)  # 1h left today
        # 3h → 1h today + 2h Wednesday
        self.assertEqual(
            prime.compute_target_date(3, settings=self.settings, now=now),
            date(2026, 12, 9),
        )

    def test_skips_weekend_by_default(self) -> None:
        now = datetime(2026, 12, 5, 20, 0, tzinfo=self.tz)  # Friday, 2h left
        # 5h → 2h Fri + need Mon
        self.assertEqual(
            prime.compute_target_date(5, settings=self.settings, now=now),
            date(2026, 12, 7),  # Monday
        )

    def test_include_weekends(self) -> None:
        settings = dict(self.settings, includeWeekends=True)
        now = datetime(2026, 12, 5, 20, 0, tzinfo=self.tz)  # Friday, 2h left
        self.assertEqual(
            prime.compute_target_date(5, settings=settings, now=now),
            date(2026, 12, 6),  # Saturday
        )


class IterationAndSizeTests(unittest.TestCase):
    def test_find_current_iteration(self) -> None:
        iterations = [
            {"id": "a", "title": "Iteration 2", "startDate": "2026-11-29", "duration": 14},
            {"id": "b", "title": "Iteration 3", "startDate": "2026-12-13", "duration": 14},
        ]
        found = prime.find_current_iteration(iterations, on=date(2026, 12, 8))
        self.assertEqual(found["id"], "a")
        self.assertEqual(
            prime.find_current_iteration(iterations, on=date(2026, 12, 20))["id"],
            "b",
        )
        self.assertIsNone(prime.find_current_iteration(iterations, on=date(2027, 1, 15)))

    def test_suggest_size(self) -> None:
        self.assertEqual(prime.suggest_size_from_estimate(1), "XS")
        self.assertEqual(prime.suggest_size_from_estimate(2), "S")
        self.assertEqual(prime.suggest_size_from_estimate(3), "M")
        self.assertEqual(prime.suggest_size_from_estimate(8), "L")
        self.assertEqual(prime.suggest_size_from_estimate(12), "XL")


class PrimeFeatureFieldsTests(unittest.TestCase):
    def test_skipped_when_disabled(self) -> None:
        cfg = {"projectTitle": "JudoSphere Planning", "primeFeatureFields": {"enabled": False}}
        result = prime.prime_feature_fields(139, size="S", estimate=4, severity="Medium", cfg=cfg)
        self.assertEqual(result["skipped"], "prime-disabled")

    def test_applies_planning_and_skips_priority(self) -> None:
        cfg = {
            "projectTitle": "JudoSphere Planning",
            "projectPersonaFieldName": "Persona",
            "roadmapProjectTitles": ["JudoSphere Roadmap 2027"],
            "roadmapAllowedIssueTypes": ["Feature", "Bug"],
            "primeFeatureFields": {
                "enabled": True,
                "teamName": "Strawhead Pirates",
                "workdayStartHour": 9,
                "workdayEndHour": 22,
                "includeWeekends": False,
                "timezone": "Europe/Berlin",
            },
        }
        planning_fields = {
            "Size": {"id": "size", "options": [{"id": "s", "name": "S"}]},
            "Estimate": {"id": "est", "dataType": "NUMBER"},
            "Severity": {
                "id": "sev",
                "options": [{"id": "m", "name": "Medium"}],
            },
            "Start date": {"id": "start", "dataType": "DATE"},
            "Target date": {"id": "target", "dataType": "DATE"},
            "Iteration": {
                "id": "iter",
                "configuration": {
                    "iterations": [
                        {
                            "id": "iter2",
                            "title": "Iteration 2",
                            "startDate": "2026-11-29",
                            "duration": 14,
                        }
                    ],
                    "completedIterations": [],
                },
            },
            "Priority": {"id": "prio", "options": [{"id": "p1", "name": "P1"}]},
            "Persona": {
                "id": "per",
                "multiSelectOptions": [{"id": "td", "name": "Tournament director"}],
            },
        }

        with mock.patch.object(
            engine,
            "ensure_task_projects",
            return_value={
                "ok": True,
                "planningItemId": "plan-item",
                "roadmapAllowed": False,
            },
        ), mock.patch.object(
            engine, "resolve_project_v2", return_value={"id": "plan-proj", "title": "JudoSphere Planning"}
        ), mock.patch.object(prime, "fetch_project_fields", return_value=planning_fields), mock.patch.object(
            prime, "update_item_field_value", return_value={"data": {}}
        ) as update, mock.patch.object(
            prime, "clear_item_field_value", return_value={"data": {}}
        ):
            result = prime.prime_feature_fields(
                139,
                size="S",
                estimate=3,
                severity="Medium",
                personas=None,
                cfg=cfg,
                now=datetime(2026, 12, 8, 10, 0, tzinfo=ZoneInfo("Europe/Berlin")),
            )

        self.assertTrue(result["ok"])
        self.assertEqual(result["planning"]["priority"], "cleared")
        self.assertEqual(result["planning"]["startDate"], "2026-12-08")
        self.assertEqual(result["planning"]["targetDate"], "2026-12-08")
        self.assertTrue(result["planning"]["fields"]["Priority"].get("cleared"))
        written_fields = {call.kwargs["field_id"] for call in update.call_args_list}
        self.assertNotIn("prio", written_fields)  # cleared via clear mutation, not update
        self.assertIn("size", written_fields)
        self.assertIn("est", written_fields)
        self.assertIn("sev", written_fields)
        self.assertIn("iter2", {c.kwargs["value"].get("iterationId") for c in update.call_args_list})


if __name__ == "__main__":
    unittest.main()
