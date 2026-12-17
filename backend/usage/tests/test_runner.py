from datetime import datetime, timedelta, timezone
from io import StringIO
from unittest import mock

import psycopg2
from django.core.management import CommandError, call_command
from django.db import connection
from django.test import SimpleTestCase, override_settings

from usage.models import CollectRun
from usage.services import runner
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_run
from usage.tests.fake_remote import NOW, FakeRemote, collect_settings, seed_runs

KST_0259 = datetime(2026, 12, 17, 2, 59, tzinfo=timezone(timedelta(hours=9)))
KST_0301 = datetime(2026, 12, 17, 3, 1, tzinfo=timezone(timedelta(hours=9)))


def other_connection():
    settings = connection.settings_dict
    return psycopg2.connect(
        dbname=settings["NAME"], user=settings["USER"], password=settings["PASSWORD"],
        host=settings["HOST"], port=settings["PORT"],
    )


class StopLoop(Exception):
    pass


@collect_settings
class LockTests(PostgresTestCase):
    def test_lock_held_elsewhere_skips_cycle(self):
        seed_runs()
        before = CollectRun.objects.count()
        holder = other_connection()
        try:
            with holder.cursor() as cursor:
                cursor.execute("SELECT pg_advisory_lock(%s)", [runner.LOCK_KEY])
            with FakeRemote() as remote:
                self.assertEqual(runner.run_once(NOW), [])
            self.assertEqual(remote.requests, [])
        finally:
            holder.close()
        self.assertEqual(CollectRun.objects.count(), before)

    def test_lock_released_after_cycle(self):
        seed_runs()
        with FakeRemote():
            runner.run_once(NOW)
        probe = other_connection()
        try:
            with probe.cursor() as cursor:
                cursor.execute("SELECT pg_try_advisory_lock(%s)", [runner.LOCK_KEY])
                self.assertTrue(cursor.fetchone()[0])
        finally:
            probe.close()

    def test_lock_key(self):
        self.assertEqual(runner.LOCK_KEY, 2112)


@collect_settings
class ConfigTests(PostgresTestCase):
    def setUp(self):
        seed_runs()

    @override_settings(SMARTSHEET_REPORT_30D="")
    def test_missing_report_fails_smartsheet_without_calls(self):
        with FakeRemote() as remote:
            runs = runner.run_once(NOW)
        jira = next(run for run in runs if run.tool == "jira")
        smartsheet = next(run for run in runs if run.tool == "smartsheet")
        self.assertEqual(jira.status, "ok")
        self.assertEqual(smartsheet.status, "failed")
        self.assertEqual(smartsheet.error, "설정 없음: SMARTSHEET_REPORT_30D")
        self.assertEqual(smartsheet.api_calls, 0)
        self.assertIsNotNone(smartsheet.finished_at)
        self.assertFalse(any("smartsheet" in url for _, url, _, _ in remote.requests))

    @override_settings(JIRA_BASE_URL="", JIRA_API_TOKEN="")
    def test_missing_jira_keys_listed(self):
        with FakeRemote():
            runs = runner.run_once(NOW)
        jira = next(run for run in runs if run.tool == "jira")
        self.assertEqual(jira.error, "설정 없음: JIRA_BASE_URL, JIRA_API_TOKEN")
        self.assertEqual(next(run for run in runs if run.tool == "smartsheet").status, "ok")

    def test_unexpected_error_fails_tool_and_continues(self):
        with FakeRemote(), mock.patch.object(runner.incremental, "run_jira", side_effect=RuntimeError("raw secret")):
            with self.assertLogs("usage.services.runner", level="ERROR"):
                runs = runner.run_once(NOW)
        jira = next(run for run in runs if run.tool == "jira")
        self.assertEqual(jira.status, "failed")
        self.assertEqual(jira.error, "예상 못한 오류: RuntimeError")
        self.assertEqual(next(run for run in runs if run.tool == "smartsheet").status, "ok")


@collect_settings
class FullRunTests(PostgresTestCase):
    def test_first_run_attempts_full_and_records_failure(self):
        with FakeRemote() as remote, mock.patch.object(runner.full_jira, "run"):
            runs = runner.run_once(NOW)
        self.assertEqual(remote.requests, [])
        self.assertEqual(
            sorted((run.tool, run.kind, run.status, run.error) for run in runs),
            [
                ("jira", "full", "ok", None),
                ("smartsheet", "full", "failed", "전체 수집은 Task 9/10"),
            ],
        )
        self.assertEqual(CollectRun.objects.filter(status="running").count(), 0)

    def test_full_hook_receives_api_and_now(self):
        with FakeRemote(), mock.patch.object(runner.full_jira, "run") as full_jira_run, \
                mock.patch.object(runner.full_smartsheet, "run") as full_smartsheet_run:
            runs = runner.run_once(NOW)
        self.assertEqual(sorted((run.tool, run.kind, run.status) for run in runs),
                         [("jira", "full", "ok"), ("smartsheet", "full", "ok")])
        jira_api, jira_now = full_jira_run.call_args.args
        self.assertIsInstance(jira_api, runner.JiraApi)
        self.assertEqual(jira_now, NOW)
        self.assertIsInstance(full_smartsheet_run.call_args.args[0], runner.SmartsheetApi)

    def test_full_due_without_base_time(self):
        self.assertTrue(runner.full_due("jira", KST_0259))

    def test_full_due_before_daily_time(self):
        make_run("jira", "incremental", "ok", KST_0259 - timedelta(minutes=1))
        self.assertFalse(runner.full_due("jira", KST_0259))

    def test_full_due_after_daily_time(self):
        make_run("jira", "incremental", "ok", KST_0259)
        make_run("jira", "full", "ok", KST_0259 - timedelta(days=1))
        make_run("jira", "full", "failed", KST_0259)
        self.assertTrue(runner.full_due("jira", KST_0301))

    def test_full_not_due_when_today_full_ok(self):
        make_run("jira", "full", "ok", datetime(2026, 12, 17, 0, 5, tzinfo=timezone(timedelta(hours=9))))
        self.assertFalse(runner.full_due("jira", KST_0301))

    def test_full_due_is_per_tool(self):
        make_run("jira", "full", "ok", KST_0301)
        make_run("smartsheet", "incremental", "ok", KST_0259)
        self.assertFalse(runner.full_due("jira", KST_0301 + timedelta(minutes=1)))
        self.assertTrue(runner.full_due("smartsheet", KST_0301 + timedelta(minutes=1)))

    @override_settings(COLLECT_DAILY_AT="09:30")
    def test_daily_time_from_settings(self):
        make_run("jira", "incremental", "ok", KST_0259)
        self.assertFalse(runner.full_due("jira", KST_0301))


class LoopTests(SimpleTestCase):
    def test_loop_survives_unexpected_error(self):
        sleeps = mock.Mock(side_effect=[None, StopLoop()])
        with mock.patch.object(runner, "run_once", side_effect=[RuntimeError("boom"), []]) as run_once:
            with self.assertLogs("usage.services.runner", level="ERROR") as logs, self.assertRaises(StopLoop):
                runner.loop(20, sleep=sleeps)
        self.assertEqual(run_once.call_count, 2)
        self.assertIn("Traceback", "\n".join(logs.output))
        self.assertLessEqual(sleeps.call_args_list[0].args[0], 20)


@collect_settings
class CommandTests(PostgresTestCase):
    def test_once_prints_runs(self):
        seed_runs()
        out = StringIO()
        with FakeRemote():
            call_command("collect", "--once", stdout=out)
        self.assertIn("jira incremental ok", out.getvalue())
        self.assertIn("smartsheet incremental ok", out.getvalue())

    @override_settings(SMARTSHEET_TOKEN="")
    def test_once_with_failure_exits_with_error(self):
        seed_runs()
        with FakeRemote(), self.assertRaises(CommandError):
            call_command("collect", "--once", stdout=StringIO())

    def test_requires_mode(self):
        with self.assertRaises(CommandError):
            call_command("collect", stdout=StringIO())

    def test_loop_uses_interval(self):
        with mock.patch.object(runner, "loop") as loop:
            call_command("collect", "--loop", stdout=StringIO())
        loop.assert_called_once_with(20)
