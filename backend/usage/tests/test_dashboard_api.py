import re
import time
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from django.conf import settings
from django.db import connection
from django.test import SimpleTestCase, override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from usage.models import (
    AccountDay, Activity, CollectRun, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet, SsUser, SsWorkspace,
)
from usage.services.api_time import KST
from usage.services.period import Period
from usage.services.reclaim import tool_reclaim
from usage.services.summary import idle_bins, tool_total
from usage.services.tool_summary import summarize_tool
from usage.tests.factories import make_row, make_run, make_sheet
from usage.tests.table_data import TODAY, make_jira_table, make_ss_table
from usage.tests.test_api import NOW, ApiCase, Tier, person

DASHBOARD = "/api/usage/dashboard/"
LAST_7 = "?from=2026-12-11&to=2026-12-17"
TOP_KEYS = {
    "today", "period", "prev", "max_days", "tools", "total", "idle_bins", "reclaim_total", "persons", "risk", "J", "S",
    "site", "tv_enabled",
}
BIN_KEYS = ["d1_30", "d31_60", "d61_90", "d91", "before"]
BIN_LABELS = ["1~30일", "31~60일", "61~90일", "90일+", "기록 전"]


class DashboardPermissionTest(ApiCase):
    def test_anonymous_401_user_403_operator_200(self):
        self.assertEqual(APIClient().get(DASHBOARD + LAST_7).status_code, 401)
        client = APIClient()
        client.force_authenticate(person("plain", Tier.USER))
        self.assertEqual(client.get(DASHBOARD + LAST_7).status_code, 403)
        self.assertEqual(self.get(DASHBOARD + LAST_7).status_code, 200)


class PeriodParamTest(ApiCase):
    def test_no_params_is_last_30_days(self):
        results = self.results(DASHBOARD)
        self.assertEqual(set(results), TOP_KEYS)
        self.assertEqual(results["today"], "2026-12-17")
        self.assertEqual(results["period"], {"from": "2026-11-18", "to": "2026-12-17", "days": 30})
        self.assertEqual(results["prev"], {"from": "2026-10-19", "to": "2026-11-17"})
        self.assertEqual(results["max_days"], 365)

    def test_bad_periods_give_invalid_period(self):
        cases = {
            "?from=2026-12-01": "from · to 를 함께 주세요",
            "?from=2026-12-10&to=2026-12-01": "시작일이 종료일보다 늦습니다",
            "?from=2026-12-10&to=2026-12-18": "종료일이 오늘보다 늦습니다",
            "?from=2025-12-17&to=2026-12-17": "조회 기간은 최대 365일입니다",
            "?from=2026-13-01&to=2026-12-17": "날짜 형식은 YYYY-MM-DD 입니다",
        }
        for query, message in cases.items():
            with self.subTest(query=query):
                response = self.get(DASHBOARD + query)
                self.assertEqual(response.status_code, 400)
                body = response.json()
                self.assertEqual(body["code"], "INVALID_PERIOD")
                self.assertEqual(body["code_no"], 40005)
                self.assertEqual(body["message"], message)

    def test_length_365_is_allowed(self):
        results = self.results(DASHBOARD + "?from=2025-12-18&to=2026-12-17")
        self.assertEqual(results["period"]["days"], 365)

    def test_to_today_kst_after_midnight(self):
        results = self.results(DASHBOARD + LAST_7, now=datetime(2026, 12, 16, 15, 30, tzinfo=UTC))
        self.assertEqual(results["today"], "2026-12-17")
        self.assertEqual(results["period"], {"from": "2026-12-11", "to": "2026-12-17", "days": 7})

    @override_settings(DASHBOARD_MAX_DAYS=7)
    def test_max_days_setting(self):
        self.assertEqual(self.results(DASHBOARD + LAST_7)["max_days"], 7)
        response = self.get(DASHBOARD + "?from=2026-12-10&to=2026-12-17")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["code"], "INVALID_PERIOD")


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class DashboardBodyTest(ApiCase):
    def test_tools_match_services_and_totals(self):
        make_jira_table()
        make_ss_table()
        results = self.results(DASHBOARD + LAST_7)
        period = Period(date(2026, 12, 11), TODAY, TODAY)
        for tool in ("jira", "smartsheet"):
            expected, facts = summarize_tool(tool, period)
            expected["reclaim"] = tool_reclaim(tool, period, facts)
            self.assertEqual(results["tools"][tool], expected)
        self.assertEqual(results["reclaim_total"], {"target": 4, "reclaimed": 2, "new": 2, "remaining": 2})
        self.assertIsNone(results["J"]["error"])
        self.assertEqual(results["risk"], [])

    def test_persons_join_both_tools(self):
        make_jira_table()
        make_ss_table()
        persons = self.results(DASHBOARD + LAST_7)["persons"]
        self.assertEqual([(p["name"], p["email"]) for p in persons], [
            ("user C", "c@x.test"), ("user A", "a@x.test"), ("user D", "d@x.test"), ("user b", "b@x.test"),
        ])
        first = persons[0]
        self.assertEqual(first["j"], {"used": False, "last": None, "count": 0, "units": []})
        self.assertEqual(first["s"], {"used": False, "last": None, "count": 0, "units": []})
        user_a = persons[1]
        self.assertEqual(user_a["j"], {"used": True, "last": "2026-12-15", "count": 1, "units": [["Alpha", 1]]})
        self.assertEqual(user_a["s"]["units"], [["S1", 2], ["S3", 1]])
        self.assertIsNone(persons[2]["s"])
        self.assertIsNone(persons[3]["j"])

    def test_jira_error_nulls_jira_parts(self):
        make_run("jira", "incremental", "failed", NOW)
        make_ss_table()
        results = self.results(DASHBOARD + LAST_7)
        self.assertEqual(results["J"]["error"], "아직 수집 전입니다")
        self.assertIsNone(results["tools"]["jira"])
        self.assertIsNotNone(results["tools"]["smartsheet"])
        self.assertEqual(results["reclaim_total"], {"target": None, "reclaimed": None, "new": None, "remaining": None})
        self.assertTrue(results["persons"])
        self.assertTrue(all(p["j"] is None for p in results["persons"]))
        self.assertEqual(results["risk"], [])

    def test_smartsheet_error_nulls_risk(self):
        make_jira_table()
        sheet = make_sheet("위험 시트")
        make_row(900, sheet, NOW, is_risk=True, risk_title="r")
        results = self.results(DASHBOARD + LAST_7)
        self.assertIsNone(results["tools"]["smartsheet"])
        self.assertIsNone(results["risk"])
        self.assertTrue(all(p["s"] is None for p in results["persons"]))

    def test_risk_rows_keep_v001_keys(self):
        make_ss_table()
        sheet = make_sheet("위험 시트")
        make_row(901, sheet, datetime(2026, 12, 16, 20, 0, tzinfo=UTC), status="진행 중", is_risk=True,
                 risk_title="일정 지연", risk_status="높음", risk_note="자재 늦음", risk_assignee="홍길동")
        make_row(902, sheet, datetime(2026, 12, 10, 1, 0, tzinfo=UTC), is_risk=True)
        make_row(903, sheet, datetime(2026, 12, 10, 1, 0, tzinfo=UTC), is_risk=True)
        make_row(904, sheet, datetime(2026, 12, 17, 1, 0, tzinfo=UTC), is_risk=False)
        make_row(905, sheet, datetime(2026, 12, 17, 1, 0, tzinfo=UTC), is_risk=True)
        SsRow.objects.filter(id=905).update(is_deleted=True)
        risk = self.results(DASHBOARD + LAST_7)["risk"]
        self.assertEqual(risk[0], {
            "t": "일정 지연", "sh": "위험 시트", "as": "홍길동", "ro": "높음", "desc": "자재 늦음", "st": "진행 중",
            "m": "2026-12-17",
        })
        self.assertEqual(risk[1:], [
            {"t": "", "sh": "위험 시트", "as": "", "ro": "", "desc": "", "st": "", "m": "2026-12-10"},
            {"t": "", "sh": "위험 시트", "as": "", "ro": "", "desc": "", "st": "", "m": "2026-12-10"},
        ])

    def test_body_has_no_tokens(self):
        make_jira_table()
        make_ss_table()
        with self.settings(JIRA_API_TOKEN="tok-secret-1", SMARTSHEET_TOKEN="sm-secret-2"):
            body = self.get(DASHBOARD + LAST_7).content.decode()
        self.assertNotIn("tok-secret-1", body)
        self.assertNotIn("sm-secret-2", body)


def cell(used, last):
    return {"used": used, "last": last, "count": 1 if used else 0, "units": []}


def bin_values(bins):
    return dict((entry["key"], entry["value"]) for entry in bins)


class TotalAndIdleBinsTest(SimpleTestCase):
    def test_total_sums_tools_and_divides_account_items_by_used(self):
        jira = {"accounts": 5, "used": 3, "unused": 2, "items": 9, "account_items": 7}
        smartsheet = {"accounts": 4, "used": 1, "unused": 3, "items": 6, "account_items": 3}
        self.assertEqual(tool_total([jira, smartsheet]), {
            "accounts": 9, "used": 4, "unused": 5, "items": 15, "account_items": 10, "per_person": 3,
        })
        self.assertEqual(tool_total([smartsheet])["per_person"], 3)
        self.assertEqual(tool_total([{**jira, "used": 0, "account_items": 0}])["per_person"], 0)
        self.assertIsNone(tool_total([]))

    def test_idle_bins_boundaries_and_before_history(self):
        today = date(2026, 12, 17)
        history = "2026-06-01"
        persons = [
            {"j": cell(False, "2026-11-17"), "s": None},
            {"j": cell(False, "2026-11-16"), "s": cell(False, "2026-10-01")},
            {"j": cell(False, "2026-10-17"), "s": None},
            {"j": cell(False, "2026-10-18"), "s": None},
            {"j": cell(False, "2026-09-18"), "s": None},
            {"j": None, "s": cell(False, "2026-09-16")},
            {"j": cell(False, None), "s": None},
            {"j": cell(False, "2026-05-31"), "s": cell(False, None)},
            {"j": cell(False, "2026-06-01"), "s": None},
            {"j": cell(True, "2026-12-17"), "s": cell(False, None)},
            {"j": cell(True, "2026-12-10"), "s": None},
        ]
        bins = idle_bins(persons, today, history)
        self.assertEqual([entry["key"] for entry in bins], BIN_KEYS)
        self.assertEqual([entry["label"] for entry in bins], BIN_LABELS)
        self.assertEqual(bin_values(bins), {"d1_30": 1, "d31_60": 2, "d61_90": 2, "d91": 2, "before": 2})

    def test_idle_bins_without_history_counts_only_missing_last_as_before(self):
        persons = [{"j": cell(False, "2026-01-01"), "s": None}, {"j": cell(False, None), "s": None}]
        self.assertEqual(bin_values(idle_bins(persons, date(2026, 12, 17), None)),
                         {"d1_30": 0, "d31_60": 0, "d61_90": 0, "d91": 1, "before": 1})


class DashboardTotalTest(ApiCase):
    def test_total_and_idle_bins_on_table_data(self):
        make_jira_table()
        make_ss_table()
        results = self.results(DASHBOARD + "?from=2026-12-14&to=2026-12-14")
        tools = results["tools"]
        expected = {
            field: tools["jira"][field] + tools["smartsheet"][field]
            for field in ("accounts", "used", "unused", "items", "account_items")
        }
        self.assertEqual({k: v for k, v in results["total"].items() if k != "per_person"}, expected)
        self.assertEqual(set(results["total"]), set(expected) | {"per_person"})
        self.assertEqual(bin_values(results["idle_bins"]), {"d1_30": 1, "d31_60": 0, "d61_90": 0, "d91": 0, "before": 2})

    def test_one_tool_null_total_uses_the_other(self):
        make_run("jira", "incremental", "failed", NOW)
        make_ss_table()
        results = self.results(DASHBOARD + LAST_7)
        smartsheet = results["tools"]["smartsheet"]
        self.assertEqual(results["total"], {
            field: smartsheet[field] for field in ("accounts", "used", "unused", "items", "account_items", "per_person")
        })

    def test_before_any_collection_total_is_null_and_bins_are_zero(self):
        results = self.results(DASHBOARD + LAST_7)
        self.assertIsNone(results["tools"]["jira"])
        self.assertIsNone(results["tools"]["smartsheet"])
        self.assertIsNone(results["total"])
        self.assertEqual(sum(entry["value"] for entry in results["idle_bins"]), 0)


def clear_data():
    for model in (Activity, AccountDay, SsRow, SsSheet, SsWorkspace, SsUser, JiraIssue, JiraProject, JiraUser,
                  CollectRun):
        model.objects.all().delete()


def grow(accounts, tickets, rows, lines):
    first_run = datetime(2026, 1, 1, 9, tzinfo=KST)
    make_run("jira", "full", "ok", first_run)
    make_run("smartsheet", "full", "ok", first_run)
    jira_keys = [f"J{n}" for n in range(accounts)]
    ss_keys = [f"u{n}@x.test" for n in range(accounts)]
    JiraUser.objects.bulk_create([
        JiraUser(account_id=key, display_name=f"사용자 {n}", email=f"u{n}@x.test", account_type="atlassian",
                 active=True, assignable=True)
        for n, key in enumerate(jira_keys)
    ])
    SsUser.objects.bulk_create([
        SsUser(email=key, name=f"사용자 {n}", seat_type="MEMBER", status="ACTIVE") for n, key in enumerate(ss_keys)
    ])
    projects = JiraProject.objects.bulk_create([
        JiraProject(id=n + 1, key=f"P{n}", name=f"프로젝트 {n}") for n in range(20)
    ])
    workspaces = SsWorkspace.objects.bulk_create([SsWorkspace(id=n + 1, name=f"워크스페이스 {n}") for n in range(5)])
    sheets = SsSheet.objects.bulk_create([
        SsSheet(id=n + 1, name=f"시트 {n}", workspace=workspaces[n % 5] if n % 10 else None) for n in range(50)
    ])
    moment = datetime(2026, 12, 1, tzinfo=KST)
    JiraIssue.objects.bulk_create([
        JiraIssue(id=n + 1, project=projects[n % 20], updated_at=moment, created_at=moment,
                  status_category=("new", "indeterminate", "done")[n % 3])
        for n in range(tickets)
    ])
    SsRow.objects.bulk_create([
        SsRow(id=n + 1, sheet=sheets[n % 50], modified_at=moment, status=("완료", "진행 중", None)[n % 3],
              is_risk=n % 25 == 0, risk_title=f"리스크 {n}")
        for n in range(rows)
    ])
    days = [TODAY - timedelta(days=n) for n in range(365)]
    half = lines // 2
    Activity.objects.bulk_create(
        [
            Activity(tool="jira", user_key=jira_keys[n % accounts], day=days[(n * 7) % 365],
                     item_id=n % tickets + 1, unit_id=(n % tickets) % 20 + 1)
            for n in range(half)
        ] + [
            Activity(tool="smartsheet", user_key=ss_keys[n % accounts], day=days[(n * 11) % 365],
                     item_id=n % rows + 1, unit_id=(n % rows) % 50 + 1)
            for n in range(lines - half)
        ],
        batch_size=5000, ignore_conflicts=True,
    )
    AccountDay.objects.bulk_create(
        [
            AccountDay(tool=tool, day=day, user_key=key)
            for day in days for tool, keys in (("jira", jira_keys), ("smartsheet", ss_keys)) for key in keys
            if (day.toordinal() + len(key)) % 9
        ],
        batch_size=10000,
    )


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class DashboardScaleTest(ApiCase):
    def measure(self, query):
        with CaptureQueriesContext(connection) as ctx:
            started = time.perf_counter()
            results = self.results(DASHBOARD + query)
            elapsed = time.perf_counter() - started
        return results, len(ctx.captured_queries), elapsed

    def test_query_count_fixed_and_fast(self):
        self.results(DASHBOARD)
        for query in ("", "?from=2025-12-18&to=2026-12-17"):
            with self.subTest(query=query):
                clear_data()
                grow(accounts=3, tickets=10, rows=10, lines=40)
                small, small_queries, _ = self.measure(query)
                clear_data()
                grow(accounts=115, tickets=4000, rows=2500, lines=30000)
                big, big_queries, elapsed = self.measure(query)
                self.assertEqual(big_queries, small_queries)
                self.assertLess(elapsed, 2.0)
                self.assertIsNotNone(big["tools"]["jira"])
                self.assertEqual(big["tools"]["jira"]["accounts"], 115)
                self.assertEqual(len(big["persons"]), 115)
                self.assertEqual(len(big["risk"]), 100)


class V001LeftoversTest(SimpleTestCase):
    def test_a1_19_v001_leftovers_gone(self):
        root = Path(settings.BASE_DIR)
        pattern = re.compile("original_build|DailyUsage|editor_account_ids")
        here = Path(__file__).resolve()
        hits = [
            str(path.relative_to(root)) for path in root.rglob("*.py")
            if ".venv" not in path.parts and path.resolve() != here and pattern.search(path.read_text(encoding="utf-8"))
        ]
        self.assertEqual(hits, [])
        self.assertFalse((root / "usage" / "tests" / "golden").exists())
        self.assertNotIn("def build", (root / "usage" / "services" / "judge.py").read_text(encoding="utf-8"))
