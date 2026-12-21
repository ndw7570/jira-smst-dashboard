import time
from datetime import date, timedelta
from io import StringIO
from unittest import mock

from django.core.management import CommandError, call_command
from django.test import SimpleTestCase, override_settings

from usage.models import AccountDay, AccountEvent, Activity, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet
from usage.services import accounts, integrity
from usage.services.integrity import NUMBERS
from usage.services.period import Period
from usage.tests import synthetic
from usage.tests.base import PostgresTestCase
from usage.tests.table_data import TODAY, make_jira_table, make_ss_table
from usage.tests.test_api import JIRA, NOW, SMARTSHEET, ApiCase, succeed

DASHBOARD = "/api/usage/dashboard/"
SYNTHETIC_NAMES = ("가상", "합성", "Synth", "synth", "_svc", "user ", "@")

SMALL_PERIODS = {
    "최근 7일": (date(2026, 12, 11), TODAY),
    "최근 30일": (date(2026, 11, 18), TODAY),
    "과거 7일": (date(2026, 12, 4), date(2026, 12, 10)),
    "오늘": (TODAY, TODAY),
}


class IntegrityPieceTest(SimpleTestCase):
    def test_mask_shapes_follow_f7_end_criteria(self):
        for name in ("김○○", "HO***", "A***", "山○○", "이름 없음"):
            self.assertTrue(integrity.is_masked(name), name)
        for name in ("a○○", "Ho***", "HOn***", "山田○○", "김민준", "1○○"):
            self.assertFalse(integrity.is_masked(name), name)

    def test_total_off_from_tool_sums_fails(self):
        block = {"accounts": 3, "used": 2, "unused": 1, "items": 5, "account_items": 4}
        board = {"tools": {"jira": block, "smartsheet": None},
                 "total": {**block, "items": 6, "per_person": 2}}
        report = integrity.Report()
        integrity.check_sum_total(report, "[t]", board)
        self.assertEqual(list(report.failures), ["I2"])
        self.assertIn("total.items=6 도구 합=5", report.failures["I2"][0])

    def test_idle_bins_off_from_hand_count_fails(self):
        board = {
            "tools": {"jira": {"history_from": "2026-06-01"}, "smartsheet": None},
            "persons": [{"j": {"used": False, "last": "2026-12-01"}, "s": None}],
            "idle_bins": [{"key": k, "label": l, "value": 1 if k == "d31_60" else 0}
                          for k, l in zip(integrity.BIN_KEYS, integrity.BIN_LABELS)],
        }
        report = integrity.Report()
        integrity.check_idle_bins(report, "[t]", board, Period(TODAY, TODAY, TODAY))
        self.assertEqual(len(report.failures["I9"]), 1)
        self.assertIn("손계산=[1, 0, 0, 0, 0]", report.failures["I9"][0])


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
        change_days = set(AccountEvent.objects.exclude(kind="changed").values_list("day", flat=True).distinct())
        self.assertEqual(len(change_days), 20)
        self.assertEqual(AccountEvent.objects.filter(kind="changed", tool="smartsheet").count(), 5)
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


def run_check(*args):
    out = StringIO()
    with mock.patch("django.utils.timezone.now", return_value=NOW):
        try:
            call_command("check_integrity", *args, stdout=out)
        except CommandError as error:
            return out.getvalue(), error
    return out.getvalue(), None


@override_settings(ACTIVITY_BACKFILL_DAYS=30, TV_SHOW_MONEY=False)
class CheckIntegrityCommandTest(PostgresTestCase):
    def setUp(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()

    def test_prints_numbers_only_and_passes(self):
        out, error = run_check("--from", "2026-12-11", "--to", "2026-12-17")
        self.assertIsNone(error, out)
        self.assertEqual([line.split()[0] for line in out.splitlines() if not line.startswith(" ")], list(NUMBERS))
        self.assertTrue(all(" 통과 " in line for line in out.splitlines() if not line.startswith(" ")), out)
        for word in SYNTHETIC_NAMES + ("Alpha", "Beta", "S1", "개발", "운영"):
            self.assertNotIn(word, out)

    def test_broken_event_fails_loudly_with_where_and_numbers(self):
        AccountEvent.objects.filter(tool="jira", kind="removed").delete()
        out, error = run_check()
        self.assertIsNotNone(error)
        self.assertIn("I17 실패", out)
        self.assertIn("jira 2026-12-13 removed 기록=0 목록 차=1", out)
        self.assertNotIn("@", out)

    def test_bad_period_is_an_error(self):
        _, error = run_check("--from", "2026-12-11")
        self.assertEqual(str(error), "from · to 를 함께 주세요")


class SeedSyntheticCommandTest(PostgresTestCase):
    @override_settings(DEBUG=False, SEED_SYNTHETIC_ALLOWED=False)
    def test_refuses_on_production_like_settings(self):
        with self.assertRaisesMessage(CommandError, "운영 같은 설정"):
            call_command("seed_synthetic", stdout=StringIO())
        self.assertFalse(Activity.objects.exists())

    @override_settings(DEBUG=True)
    def test_refuses_when_data_exists(self):
        make_jira_table()
        with self.assertRaisesMessage(CommandError, "이미 데이터가 있습니다"):
            call_command("seed_synthetic", stdout=StringIO())

    @override_settings(DEBUG=False, SEED_SYNTHETIC_ALLOWED=True, ACTIVITY_BACKFILL_DAYS=30, TV_SHOW_MONEY=False)
    def test_flag_allows_seed_and_seeded_db_passes_check(self):
        call_command("seed_synthetic", "--today", "2026-12-17", stdout=StringIO())
        self.assertEqual(Activity.objects.count(), 30000)
        out, error = run_check()
        self.assertIsNone(error, out)
