from datetime import date, timedelta
from unittest import mock

from django.test import override_settings

from usage.models import CollectRun, DailyUsage, JiraUser
from usage.services import daily_usage, runner
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_issue, make_jira_user, make_project, make_row, make_run, make_sheet, make_ss_user
from usage.tests.fake_remote import NOW, FakeRemote, collect_settings, reply, seed_runs

TODAY_KST = date(2026, 12, 17)


def seed_targets():
    hong = make_jira_user("acc-hong", "홍길동", "hong@example.com")
    make_jira_user("acc-kim", "김철수", "kim@example.com")
    make_jira_user("acc-app", "앱", account_type="app")
    outsider = make_jira_user("acc-out", "외부", "out@example.com", assignable=False)
    project = make_project("P01")
    make_issue(101, project, NOW - timedelta(days=2), assignee=hong)
    make_issue(102, project, NOW - timedelta(days=10), reporter=outsider)
    hong_seat = make_ss_user("hong@example.com", "홍길동")
    make_ss_user("lee@example.com", "이영희")
    make_ss_user("viewer@example.com", "뷰어", seat_type="VIEWER")
    make_ss_user("left@example.com", "퇴사", status="INACTIVE")
    make_row(201, make_sheet("시트"), NOW - timedelta(days=1), modifier=hong_seat)


def usage_rows(day=TODAY_KST):
    return set(DailyUsage.objects.filter(day=day).values_list("tool", "user_key", "status", "last_active_at"))


@collect_settings
class RecordTests(PostgresTestCase):
    def setUp(self):
        seed_targets()
        seed_runs()

    def test_one_row_per_target_account_per_tool_before_merging(self):
        self.assertEqual(daily_usage.record(NOW), 5)
        self.assertEqual(usage_rows(), {
            ("jira", "acc-hong", "active", NOW - timedelta(days=2)),
            ("jira", "acc-kim", "unused", None),
            ("jira", "acc-out", "caution", NOW - timedelta(days=10)),
            ("smartsheet", "hong@example.com", "active", NOW - timedelta(days=1)),
            ("smartsheet", "lee@example.com", "unused", None),
        })

    def test_same_day_twice_keeps_row_count(self):
        daily_usage.record(NOW)
        self.assertEqual(daily_usage.record(NOW + timedelta(hours=1)), 5)
        self.assertEqual(DailyUsage.objects.count(), 5)

    def test_rerun_same_day_overwrites_to_current_targets(self):
        daily_usage.record(NOW)
        JiraUser.objects.filter(account_id="acc-kim").update(assignable=False)
        self.assertEqual(daily_usage.record(NOW + timedelta(hours=1)), 4)
        self.assertEqual(
            sorted(DailyUsage.objects.filter(tool="jira").values_list("user_key", flat=True)), ["acc-hong", "acc-out"],
        )

    def test_day_is_kst(self):
        late_utc = NOW.replace(hour=16)
        daily_usage.record(late_utc)
        self.assertEqual(set(DailyUsage.objects.values_list("day", flat=True)), {date(2026, 12, 18)})


@collect_settings
class CleanupTests(PostgresTestCase):
    def test_old_incremental_ok_removed_failed_and_full_kept(self):
        eight_days_ago = NOW - timedelta(days=8)
        make_run("jira", "incremental", "ok", eight_days_ago)
        failed = make_run("jira", "incremental", "failed", eight_days_ago)
        full = make_run("smartsheet", "full", "ok", eight_days_ago)
        recent = make_run("smartsheet", "incremental", "ok", NOW - timedelta(days=6))
        self.assertEqual(daily_usage.cleanup(NOW), 1)
        self.assertEqual(set(CollectRun.objects.values_list("id", flat=True)), {failed.id, full.id, recent.id})


@collect_settings
class RunnerRecordTests(PostgresTestCase):
    def test_both_full_runs_ok_record_and_clean_up(self):
        make_jira_user("acc-hong", "홍길동", "hong@example.com")
        old = make_run("jira", "incremental", "ok", NOW - timedelta(days=8))
        with FakeRemote(), mock.patch.object(runner.full_jira, "run"):
            runs = runner.run_once(NOW)
        self.assertEqual(sorted((run.tool, run.kind, run.status) for run in runs),
                         [("jira", "full", "ok"), ("smartsheet", "full", "ok")])
        self.assertEqual(
            set(DailyUsage.objects.filter(day=TODAY_KST).values_list("tool", "user_key")),
            {("jira", "acc-hong"), ("smartsheet", "hong@example.com"), ("smartsheet", "kim@example.com"),
             ("smartsheet", "lee@example.com")},
        )
        self.assertFalse(CollectRun.objects.filter(id=old.id).exists())

    def test_each_tool_records_once_its_own_full_run_is_ok(self):
        make_jira_user("acc-hong", "홍길동", "hong@example.com")
        with FakeRemote() as remote, mock.patch.object(runner.full_jira, "run"):
            remote.queue("/2.0/users", reply(500))
            runner.run_once(NOW)
        self.assertEqual(
            set(DailyUsage.objects.filter(day=TODAY_KST).values_list("tool", "user_key")), {("jira", "acc-hong")},
        )
        jira_rows = list(DailyUsage.objects.filter(tool="jira").values_list("id", flat=True))
        later = NOW + runner.FULL_RETRY_AFTER
        with FakeRemote(), mock.patch.object(runner.full_jira, "run"):
            runs = runner.run_once(later)
        self.assertEqual(sorted((run.tool, run.kind, run.status) for run in runs),
                         [("jira", "incremental", "ok"), ("smartsheet", "full", "ok")])
        self.assertEqual(DailyUsage.objects.filter(day=TODAY_KST, tool="smartsheet").count(), 3)
        self.assertEqual(list(DailyUsage.objects.filter(tool="jira").values_list("id", flat=True)), jira_rows)

    def test_record_for_one_tool_keeps_other_tool_rows(self):
        make_jira_user("acc-hong", "홍길동", "hong@example.com")
        make_ss_user("hong@example.com", "홍길동")
        seed_runs()
        daily_usage.record(NOW)
        JiraUser.objects.filter(account_id="acc-hong").update(assignable=False)
        self.assertEqual(daily_usage.record(NOW, ["jira"]), 0)
        self.assertEqual(set(DailyUsage.objects.values_list("tool", flat=True)), {"smartsheet"})

    def test_failed_record_is_retried_on_next_incremental_cycle(self):
        make_jira_user("acc-hong", "홍길동", "hong@example.com")
        with FakeRemote(), mock.patch.object(runner.full_jira, "run"),                 mock.patch.object(runner.daily_usage, "record", side_effect=RuntimeError("boom")):
            with self.assertRaises(RuntimeError):
                runner.run_once(NOW)
        self.assertEqual(DailyUsage.objects.count(), 0)
        with FakeRemote():
            runs = runner.run_once(NOW + timedelta(seconds=20))
        self.assertEqual({run.kind for run in runs}, {"incremental"})
        self.assertEqual(DailyUsage.objects.filter(day=TODAY_KST, tool="smartsheet").count(), 3)

    def test_recorded_day_not_rewritten_by_incremental_cycle(self):
        make_jira_user("acc-hong", "홍길동", "hong@example.com")
        make_ss_user("hong@example.com", "홍길동")
        seed_runs()
        daily_usage.record(NOW)
        with FakeRemote(), mock.patch.object(runner.daily_usage, "record") as record:
            runner.run_once(NOW + timedelta(seconds=20))
        record.assert_not_called()

    @override_settings(COLLECT_DAILY_AT="23:00")
    def test_incremental_cycle_before_todays_full_records_nothing(self):
        make_jira_user("acc-hong", "홍길동", "hong@example.com")
        for tool in ("jira", "smartsheet"):
            make_run(tool, "incremental", "ok", NOW - timedelta(minutes=10))
        with FakeRemote():
            runner.run_once(NOW)
        self.assertEqual(DailyUsage.objects.count(), 0)
