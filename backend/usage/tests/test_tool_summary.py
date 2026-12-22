from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal

from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext

from usage.models import (
    AccountDay, Activity, CollectRun, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet, SsUser, SsWorkspace,
)
from usage.services.api_time import KST
from usage.services.period import Period
from usage.services.tool_summary import per_person, summarize_tool
from usage.tests.factories import (
    make_account_days, make_activity, make_jira_user, make_project, make_row, make_run, make_ss_user, make_workspace,
)
from usage.tests.table_data import ALPHA, BETA, T1, T2, TODAY, days_between, make_jira_table, make_ss_table

LAST_7 = Period(date(2026, 12, 11), TODAY, TODAY)
COUNT_FIELDS = ("accounts", "accounts_note", "used", "unused", "outsiders", "items", "per_person")


def counts(result):
    return {name: result[name] for name in COUNT_FIELDS}


def walk(nodes):
    for node in nodes:
        yield node
        yield from walk(node["children"])


def node(node_id, name, value, people, last_days, children=()):
    return {
        "id": node_id, "name": name, "value": value, "people": people, "last_days": last_days,
        "children": list(children),
    }


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class JiraTableTests(TestCase):
    def setUp(self):
        make_jira_table()

    def test_case_1_last_7_days(self):
        result, facts = summarize_tool("jira", LAST_7)
        self.assertEqual(counts(result), {
            "accounts": 3, "accounts_note": None, "used": 2, "unused": 1, "outsiders": 1, "items": 2,
            "per_person": 1,
        })
        self.assertEqual(facts.accounts, frozenset({"A", "C", "D"}))
        self.assertEqual(facts.used_keys, frozenset({"A", "D"}))
        self.assertEqual(facts.last_by_key, {"A": date(2026, 12, 15), "D": date(2026, 12, 16), "E": TODAY})
        self.assertEqual(facts.items_by_key, {"A": {T1}, "D": {T2}, "E": {T2}})
        self.assertEqual(facts.units_by_key, {"A": {ALPHA: 1}, "D": {ALPHA: 1}, "E": {ALPHA: 1}})
        self.assertEqual(facts.unit_names, {ALPHA: "Alpha"})
        self.assertEqual(result["history_from"], "2026-11-01")

    def test_fill_pending_counts_days_without_ok_fill(self):
        for day, status in ((16, "ok"), (12, "ok"), (15, "failed"), (1, "ok")):
            CollectRun.objects.create(
                tool="jira", kind="fill", status=status, started_at=datetime(2026, 12, 17, tzinfo=KST),
                fill_day=date(2026, 12, day),
            )
        result, _ = summarize_tool("jira", LAST_7)
        self.assertEqual(result["fill_pending"], 4)

    def test_fill_pending_zero_before_history_from(self):
        result, _ = summarize_tool("jira", Period(date(2026, 10, 20), date(2026, 10, 31), TODAY))
        self.assertEqual(result["fill_pending"], 0)

    def test_fill_pending_zero_without_history_from(self):
        CollectRun.objects.all().delete()
        result, _ = summarize_tool("jira", LAST_7)
        self.assertEqual(result["fill_pending"], 0)

    def test_fill_pending_starts_at_history_from(self):
        result, _ = summarize_tool("jira", Period(date(2026, 10, 30), date(2026, 11, 3), TODAY))
        self.assertEqual(result["fill_pending"], 3)

    def test_case_1_shapes(self):
        result, _ = summarize_tool("jira", LAST_7)
        self.assertEqual(result["levels"], [
            {"key": "space", "total": 2, "active": 1},
            {"key": "project", "total": 2, "active": 1},
            {"key": "ticket", "total": None, "active": 2},
        ])
        self.assertEqual(bare(result["tree"]), [node(f"j:{ALPHA}", "Alpha", 2, 3, 0, [
            node(f"j:{ALPHA}:done", "완료", 1, 2, None),
            node(f"j:{ALPHA}:indeterminate", "진행 중", 1, 1, None),
        ])])
        self.assertEqual(result["daily"], [
            {"day": "2026-12-11", "value": 0}, {"day": "2026-12-12", "value": 0}, {"day": "2026-12-13", "value": 0},
            {"day": "2026-12-14", "value": 0}, {"day": "2026-12-15", "value": 1}, {"day": "2026-12-16", "value": 1},
            {"day": "2026-12-17", "value": 1},
        ])
        self.assertEqual(result["top"], [{"id": f"j:{ALPHA}", "name": "Alpha", "value": 2}])
        self.assertEqual(bare(result["quiet"]), [{"id": f"j:{BETA}", "name": "Beta", "last_day": None, "workspace": None}])

    def test_case_2_past_period(self):
        result, facts = summarize_tool("jira", Period(date(2026, 12, 4), date(2026, 12, 10), TODAY))
        self.assertEqual(counts(result), {
            "accounts": 3, "accounts_note": None, "used": 1, "unused": 2, "outsiders": 0, "items": 1,
            "per_person": 1,
        })
        self.assertEqual(facts.accounts, frozenset({"A", "B", "C"}))

    def test_case_3_before_saved_lists(self):
        result, facts = summarize_tool("jira", Period(date(2026, 11, 20), date(2026, 11, 26), TODAY))
        self.assertEqual(counts(result), {
            "accounts": 3, "accounts_note": "계정 목록 저장 전 기간 · 현재 목록 기준", "used": 0, "unused": 3,
            "outsiders": 0, "items": 0, "per_person": 0,
        })
        self.assertEqual(facts.accounts, frozenset({"A", "C", "D"}))
        self.assertEqual(result["tree"], [])
        self.assertEqual(result["top"], [])

    def test_note_when_list_of_end_day_missing(self):
        AccountDay.objects.filter(tool="jira", day=date(2026, 12, 10)).delete()
        result, facts = summarize_tool("jira", Period(date(2026, 12, 4), date(2026, 12, 10), TODAY))
        self.assertEqual(result["accounts_note"], "12-09 목록 기준")
        self.assertEqual(facts.accounts, frozenset({"A", "B", "C"}))

    def test_activity_on_start_day_is_used(self):
        make_activity("jira", "C", date(2026, 12, 11), 3, ALPHA)
        result, facts = summarize_tool("jira", LAST_7)
        self.assertIn("C", facts.used_keys)
        self.assertEqual(result["unused"], 0)

    def test_activity_day_before_start_is_unused(self):
        make_activity("jira", "C", date(2026, 12, 10), 3, ALPHA)
        result, facts = summarize_tool("jira", LAST_7)
        self.assertNotIn("C", facts.used_keys)
        self.assertEqual(result["unused"], 1)
        self.assertEqual(facts.last_by_key["C"], date(2026, 12, 10))

    def test_single_day_period(self):
        result, _ = summarize_tool("jira", Period(TODAY, TODAY, TODAY))
        self.assertEqual(result["daily"], [{"day": "2026-12-17", "value": 1}])
        self.assertEqual(result["items"], 1)
        self.assertEqual(result["outsiders"], 1)

    def test_item_counted_in_latest_unit(self):
        make_activity("jira", "A", date(2026, 12, 5), 3, ALPHA)
        make_activity("jira", "C", date(2026, 12, 15), 3, BETA)
        result, facts = summarize_tool("jira", Period(date(2026, 12, 1), TODAY, TODAY))
        self.assertEqual(result["top"], [
            {"id": f"j:{ALPHA}", "name": "Alpha", "value": 2}, {"id": f"j:{BETA}", "name": "Beta", "value": 1},
        ])
        self.assertEqual([(n["id"], n["value"]) for n in result["tree"]], [(f"j:{ALPHA}", 2), (f"j:{BETA}", 1)])
        self.assertEqual(facts.units_by_key["A"], {ALPHA: 1, BETA: 1})
        self.assertEqual(result["levels"][0], {"key": "space", "total": 2, "active": 2})
        self.assertEqual(result["quiet"], [])

    def test_unit_with_period_rows_is_not_quiet(self):
        make_activity("jira", "C", date(2026, 12, 12), 3, BETA)
        make_activity("jira", "A", date(2026, 12, 15), 3, ALPHA)
        result, _ = summarize_tool("jira", LAST_7)
        self.assertEqual(bare(result["quiet"]), [])
        self.assertEqual(result["top"], [{"id": f"j:{ALPHA}", "name": "Alpha", "value": 3}])
        self.assertEqual(result["levels"][0], {"key": "space", "total": 2, "active": 1})

    def test_deleted_unit(self):
        JiraProject.objects.create(id=103, key="GONE", name="Gone", is_deleted=True)
        make_activity("jira", "A", date(2026, 12, 14), 4, 103)
        result, _ = summarize_tool("jira", LAST_7)
        self.assertEqual(result["items"], 3)
        self.assertIn(("j:103", "Gone (삭제됨)", 1), [(n["id"], n["name"], n["value"]) for n in result["tree"]])
        self.assertIn({"id": "j:103", "name": "Gone (삭제됨)", "value": 1}, result["top"])
        self.assertEqual(result["levels"][0], {"key": "space", "total": 2, "active": 1})
        self.assertEqual(result["levels"][1], {"key": "project", "total": 2, "active": 1})
        self.assertNotIn("Gone (삭제됨)", [q["name"] for q in result["quiet"]])

    def test_tree_sums_and_order(self):
        make_project("GAMMA", "Gamma", project_id=104)
        for item in range(10, 14):
            make_activity("jira", "C", date(2026, 12, 12), item, 104)
        make_activity("jira", "A", date(2026, 12, 13), 20, BETA)
        result, _ = summarize_tool("jira", LAST_7)
        self.assertEqual(sum(n["value"] for n in result["tree"]), result["items"])
        for parent in walk(result["tree"]):
            values = [child["value"] for child in parent["children"]]
            if values:
                self.assertEqual(sum(values), parent["value"])
            self.assertGreater(parent["value"], 0)
            keys = [(-c["value"], c["name"]) for c in parent["children"]]
            self.assertEqual(keys, sorted(keys))
        self.assertEqual([n["name"] for n in result["tree"]], ["Gamma", "Alpha", "Beta"])
        self.assertEqual([n["last_days"] for n in result["tree"]], [5, 0, 4])
        self.assertEqual([n["people"] for n in result["tree"]], [1, 3, 1])
        self.assertTrue(all(c["last_days"] is None for n in result["tree"] for c in n["children"]))
        self.assertEqual(result["tree"][0]["children"], [node("j:104:other", "기타", 4, 1, None)])

    def test_daily_counts_distinct_items(self):
        make_activity("jira", "C", date(2026, 12, 16), T2, ALPHA)
        make_activity("jira", "C", date(2026, 12, 16), T1, ALPHA)
        result, _ = summarize_tool("jira", LAST_7)
        self.assertEqual(len(result["daily"]), 7)
        self.assertEqual(result["daily"][5], {"day": "2026-12-16", "value": 2})

    def test_top_at_most_10(self):
        for n in range(12):
            make_project(f"P{n}", f"P{n:02d}", project_id=200 + n)
            make_activity("jira", "A", date(2026, 12, 14), 300 + n, 200 + n)
        result, _ = summarize_tool("jira", LAST_7)
        self.assertEqual(len(result["top"]), 10)
        self.assertEqual(result["top"][0], {"id": f"j:{ALPHA}", "name": "Alpha", "value": 2})
        self.assertEqual(result["top"][1], {"id": "j:200", "name": "P00", "value": 1})

    def test_quiet_order(self):
        make_project("ECHO", "Echo", project_id=105)
        make_project("GAMMA", "Gamma", project_id=106)
        make_project("DELTA", "Delta", project_id=107)
        make_activity("jira", "A", date(2026, 11, 1), 50, 106)
        make_activity("jira", "A", date(2026, 11, 20), 51, 107)
        result, _ = summarize_tool("jira", LAST_7)
        self.assertEqual(bare(result["quiet"]), [
            {"id": f"j:{BETA}", "name": "Beta", "last_day": None, "workspace": None},
            {"id": "j:105", "name": "Echo", "last_day": None, "workspace": None},
            {"id": "j:106", "name": "Gamma", "last_day": "2026-11-01", "workspace": None},
            {"id": "j:107", "name": "Delta", "last_day": "2026-11-20", "workspace": None},
        ])

    def test_same_named_units_stay_apart(self):
        make_project("TWIN", "Alpha", project_id=108)
        make_activity("jira", "A", date(2026, 12, 14), 3, 108)
        _, facts = summarize_tool("jira", LAST_7)
        self.assertEqual(facts.units_by_key["A"], {ALPHA: 1, 108: 1})
        self.assertEqual(facts.unit_names[108], "Alpha")

    def test_per_person_rounds_half_up(self):
        make_activity("jira", "A", date(2026, 12, 14), 3, ALPHA)
        result, _ = summarize_tool("jira", LAST_7)
        self.assertEqual(result["per_person"], 2)

    def test_account_items_excludes_outsider_only_items(self):
        result, _ = summarize_tool("jira", LAST_7)
        self.assertEqual(result["items"], 2)
        self.assertEqual(result["account_items"], 2)
        make_activity("jira", "E", date(2026, 12, 14), 3, ALPHA)
        result, _ = summarize_tool("jira", LAST_7)
        self.assertEqual(result["items"], 3)
        self.assertEqual(result["account_items"], 2)
        self.assertEqual(result["per_person"], per_person(result["account_items"], result["used"]))

    def test_per_person_is_half_up_of_account_items_over_used(self):
        make_activity("jira", "A", date(2026, 12, 14), 3, ALPHA)
        result, _ = summarize_tool("jira", LAST_7)
        expected = int((Decimal(result["account_items"]) / Decimal(result["used"])).quantize(Decimal("1"), ROUND_HALF_UP))
        self.assertEqual(result["per_person"], expected)


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class SmartsheetTableTests(TestCase):
    def setUp(self):
        make_ss_table()

    def test_ss_table(self):
        result, facts = summarize_tool("smartsheet", LAST_7)
        self.assertEqual(counts(result), {
            "accounts": 3, "accounts_note": None, "used": 2, "unused": 1, "outsiders": 1, "items": 4,
            "per_person": 2,
        })
        self.assertEqual(result["levels"], [
            {"key": "workspace", "total": 2, "active": 2},
            {"key": "sheet", "total": 3, "active": 2},
            {"key": "row", "total": None, "active": 4},
        ])
        self.assertEqual(bare(result["tree"]), [
            node("w:1", "개발", 2, 2, 1, [node("s:11", "S1", 2, 2, 1, [
                node("s:11:done", "완료", 1, 2, None), node("s:11:prog", "진행", 1, 1, None),
            ])]),
            node("w:other", "기타", 1, 1, 0, [node("s:13", "S3", 1, 1, 0, [node("s:13:hold", "보류", 1, 1, None)])]),
            node("w:2", "운영", 1, 1, 0, [node("s:12", "S2", 1, 1, 0, [node("s:12:other", "기타", 1, 1, None)])]),
        ])
        self.assertEqual(result["top"], [
            {"id": "s:11", "name": "S1", "value": 2}, {"id": "s:12", "name": "S2", "value": 1},
            {"id": "s:13", "name": "S3", "value": 1},
        ])
        self.assertEqual(bare(result["quiet"]), [{"id": "s:14", "name": "S4", "last_day": None, "workspace": "운영"}])
        self.assertEqual([d["value"] for d in result["daily"]], [0, 0, 0, 0, 1, 2, 2])
        self.assertEqual(facts.units_by_key["a@x.test"], {11: 2, 13: 1})
        self.assertEqual(facts.unit_names, {11: "S1", 12: "S2", 13: "S3"})
        self.assertEqual(facts.items_by_key["b@x.test"], {111})
        self.assertEqual(result["history_from"], "2026-11-01")
        self.assertEqual(result["fill_pending"], 0)

    def test_deleted_unit_and_other_sheet(self):
        dev = make_workspace(1, "개발")
        gone = SsSheet.objects.create(id=15, workspace=dev, name="S5", is_deleted=True)
        make_row(151, gone, datetime(2026, 12, 14, tzinfo=KST), status="완료")
        make_activity("smartsheet", "c@x.test", date(2026, 12, 14), 151, 15)
        result, _ = summarize_tool("smartsheet", LAST_7)
        self.assertEqual(result["items"], 5)
        dev_node = next(n for n in result["tree"] if n["id"] == "w:1")
        self.assertIn("S5 (삭제됨)", [c["name"] for c in dev_node["children"]])
        self.assertIn({"id": "s:15", "name": "S5 (삭제됨)", "value": 1}, result["top"])
        self.assertEqual(result["levels"][1], {"key": "sheet", "total": 3, "active": 2})
        other = next(n for n in result["tree"] if n["id"] == "w:other")
        self.assertEqual(other["name"], "기타")
        self.assertNotIn("S3", [q["name"] for q in result["quiet"]])
        self.assertNotIn("S5 (삭제됨)", [q["name"] for q in result["quiet"]])
        for level in result["levels"][:2]:
            self.assertLessEqual(level["active"], level["total"])

    def test_quiet_sheet_names_its_deleted_workspace(self):
        closed = SsWorkspace.objects.create(id=3, name="폐쇄", is_deleted=True)
        SsSheet.objects.create(id=16, workspace=closed, name="S6")
        result, _ = summarize_tool("smartsheet", LAST_7)
        self.assertIn({"id": "s:16", "name": "S6", "last_day": None, "workspace": "폐쇄 (삭제됨)"}, bare(result["quiet"]))


INFO_KEYS = ("owner", "progress", "created", "first_activity")


def bare(items):
    return [
        {
            **{key: value for key, value in item.items() if key not in INFO_KEYS},
            **({"children": bare(item["children"])} if "children" in item else {}),
        }
        for item in items
    ]


def grow(factor):
    make_run("jira", "full", "ok", datetime(2026, 12, 1, 9, tzinfo=KST))
    make_run("smartsheet", "full", "ok", datetime(2026, 12, 1, 9, tzinfo=KST))
    workspace = make_workspace(1, "W")
    days = days_between(date(2026, 12, 1), TODAY)
    for n in range(factor):
        key = f"u{n}"
        make_jira_user(key, key)
        make_ss_user(f"{key}@x.test", key)
        make_project(f"K{n}", f"K{n}", project_id=1000 + n)
        sheet = SsSheet.objects.create(id=1000 + n, workspace=workspace, name=f"S{n}")
        for item in range(3):
            item_id = 10000 + n * 10 + item
            make_row(item_id, sheet, datetime(2026, 12, 10, tzinfo=KST))
            for day in days[::5]:
                make_activity("jira", key, day, item_id, 1000 + n)
                make_activity("smartsheet", f"{key}@x.test", day, item_id, 1000 + n)
    make_account_days("jira", days[:-1], [f"u{n}" for n in range(factor)])
    make_account_days("smartsheet", days[:-1], [f"u{n}@x.test" for n in range(factor)])


def clear():
    for model in (Activity, AccountDay, CollectRun, JiraIssue, SsRow, SsSheet, SsWorkspace, JiraProject, JiraUser,
                  SsUser):
        model.objects.all().delete()


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class QueryCountTests(TestCase):
    def query_count(self, tool, factor):
        clear()
        grow(factor)
        with CaptureQueriesContext(connection) as ctx:
            summarize_tool(tool, Period(date(2026, 12, 4), date(2026, 12, 10), TODAY))
            summarize_tool(tool, LAST_7)
        return len(ctx.captured_queries)

    def test_query_count_fixed(self):
        for tool in ("jira", "smartsheet"):
            with self.subTest(tool=tool):
                self.assertEqual(self.query_count(tool, 10), self.query_count(tool, 1))
