import time
from datetime import date, timedelta

from django.db.models import Exists, OuterRef
from django.test import override_settings

from usage.models import AccountDay, AccountEvent, Activity, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet
from usage.services import accounts
from usage.tests import integrity
from usage.tests.integrity import NUMBERS
from usage.tests import synthetic
from usage.tests.base import PostgresTestCase
from usage.tests.table_data import TODAY, make_jira_table, make_ss_table
from usage.tests.test_api import JIRA, NOW, SMARTSHEET, ApiCase, succeed

DASHBOARD = "/api/usage/dashboard/"

SMALL_PERIODS = {
    "최근 7일": (date(2026, 12, 11), TODAY),
    "최근 30일": (date(2026, 11, 18), TODAY),
    "과거 7일": (date(2026, 12, 4), date(2026, 12, 10)),
    "오늘": (TODAY, TODAY),
}


def assert_all_pass(case, report):
    message = "\n".join(report.lines())
    case.assertTrue(report.passed, message)
    case.assertEqual([n for n in NUMBERS if report.checks[n] == 0], [], message)


@override_settings(ACTIVITY_BACKFILL_DAYS=30, TV_SHOW_MONEY=False)
class SmallSetIntegrityTest(PostgresTestCase):
    @classmethod
    def setUpTestData(cls):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()

    def test_invariants_hold_on_table_data(self):
        report, merged = integrity.run("작은 벌", SMALL_PERIODS, NOW)
        assert_all_pass(self, report)
        self.assertEqual(merged["최근 7일"], {"jira": 0, "smartsheet": 0})


@override_settings(ACTIVITY_BACKFILL_DAYS=30, TV_SHOW_MONEY=False)
class BigSetIntegrityTest(ApiCase):
    @classmethod
    def setUpTestData(cls):
        cls.data = synthetic.build(TODAY, NOW)

    def test_invariants_hold_on_big_set_four_periods(self):
        report, merged = integrity.run("큰 벌", synthetic.big_periods(TODAY), NOW)
        assert_all_pass(self, report)
        for name in ("최근 7일", "최근 30일", "과거 30일"):
            self.assertEqual(merged[name], {"jira": 2, "smartsheet": 1}, name)

    def test_a1_14_dashboard_under_two_seconds_on_big_set(self):
        for query in ("", "?from=2025-12-18&to=2026-12-17"):
            with self.subTest(query=query):
                started = time.perf_counter()
                results = self.results(DASHBOARD + query)
                elapsed = time.perf_counter() - started
                self.assertLess(elapsed, 2.0)
                self.assertEqual(results["tools"]["jira"]["accounts"], 115)

    def test_big_set_shape(self):
        self.assertEqual(len(accounts.account_list("jira")), 115)
        self.assertEqual(len(accounts.account_list("smartsheet")), 45)
        self.assertEqual(JiraIssue.objects.count(), 4000)
        self.assertEqual(SsRow.objects.count(), 2500)
        self.assertEqual(Activity.objects.count(), 30000)
        year = {TODAY - timedelta(days=n) for n in range(365)}
        for tool in ("jira", "smartsheet"):
            saved = set(AccountDay.objects.filter(tool=tool).values_list("day", flat=True).distinct())
            self.assertEqual(len(year - saved), 7, tool)
            self.assertEqual(saved - year, set(), tool)
        kept = Exists(AccountDay.objects.filter(day=OuterRef("day"), tool=OuterRef("tool"), user_key=OuterRef("user_key")))
        events = AccountEvent.objects.annotate(kept=kept)
        kept_seat = events.filter(kind="changed", reason="seat_changed", kept=True)
        change_days = set(events.exclude(id__in=kept_seat.values("id")).values_list("day", flat=True).distinct())
        self.assertEqual(len(change_days), 20)
        self.assertEqual(kept_seat.filter(tool="smartsheet").count(), 5)
        jira_emails = set(JiraUser.objects.filter(email__isnull=False).values_list("email", flat=True))
        pairs = {key.lower() for key in accounts.account_list("smartsheet")} & jira_emails
        self.assertEqual(len(pairs), 30)
        self.assertEqual(JiraProject.objects.filter(is_deleted=True).count(), 2)
        self.assertEqual(SsSheet.objects.filter(workspace__isnull=True).count(), 3)
        jira_active_units = set(Activity.objects.filter(tool="jira").values_list("unit_id", flat=True))
        ss_active_units = set(Activity.objects.filter(tool="smartsheet").values_list("unit_id", flat=True))
        alive_jira = set(JiraProject.objects.filter(is_deleted=False).values_list("id", flat=True))
        alive_sheets = set(SsSheet.objects.filter(workspace__isnull=False).values_list("id", flat=True))
        self.assertEqual(len(alive_jira - jira_active_units), 4)
        self.assertEqual(len(alive_sheets - ss_active_units), 6)
        deleted_jira = set(JiraProject.objects.filter(is_deleted=True).values_list("id", flat=True))
        self.assertEqual(len(jira_active_units & deleted_jira), 2)
        units_per_item = {}
        for item, unit in Activity.objects.filter(tool="jira").values_list("item_id", "unit_id"):
            units_per_item.setdefault(item, set()).add(unit)
        self.assertEqual(sum(1 for units in units_per_item.values() if len(units) > 1), 10)
        listed_ever = {
            tool: set(AccountDay.objects.filter(tool=tool).values_list("user_key", flat=True).distinct())
            for tool in ("jira", "smartsheet")
        }
        outsiders = {
            (tool, key) for tool, key in Activity.objects.values_list("tool", "user_key").distinct()
            if key not in listed_ever[tool]
        }
        self.assertEqual(len(outsiders), 5)

