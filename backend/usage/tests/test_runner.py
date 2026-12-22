from datetime import datetime, timedelta, timezone
from io import StringIO
from unittest import mock

import psycopg2
from django.core.management import CommandError, call_command
from django.db import connection
from django.test import SimpleTestCase, override_settings

from usage.models import CollectRun
from usage.services import runner
from usage.services.http import ApiCallError
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_run
from usage.tests.fake_remote import NOW, FakeRemote, collect_settings, reply, seed_runs, without_fill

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
                self.assertIsNone(runner.run_once(NOW))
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
@without_fill
class ConfigFormatTests(PostgresTestCase):
    def setUp(self):
        seed_runs()

    def run_cycle(self, now=NOW):
        with FakeRemote() as remote:
            runs = runner.run_once(now)
        return {run.tool: run for run in runs}, remote

    @override_settings(COLLECT_DAILY_AT="3:00")
    def test_bad_daily_at_fails_both_tools_without_calls(self):
        runs, remote = self.run_cycle()
        for tool in ("jira", "smartsheet"):
            self.assertEqual((runs[tool].status, runs[tool].error), ("failed", "설정 형식 오류: COLLECT_DAILY_AT"))
            self.assertEqual(runs[tool].api_calls, 0)
            self.assertIsNotNone(runs[tool].finished_at)
        self.assertEqual(remote.requests, [])

    @override_settings(SMARTSHEET_WORKSPACES="1,12a")
    def test_bad_workspaces_fails_smartsheet_only_without_value(self):
        runs, remote = self.run_cycle()
        self.assertEqual(runs["jira"].status, "ok")
        self.assertEqual(runs["smartsheet"].error, "설정 형식 오류: SMARTSHEET_WORKSPACES")
        self.assertFalse(any("smartsheet" in url for _, url, _, _ in remote.requests))

    @override_settings(COLLECT_INTERVAL_SEC="abc")
    def test_bad_interval_fails_both_tools(self):
        runs, _ = self.run_cycle()
        self.assertEqual({run.error for run in runs.values()}, {"설정 형식 오류: COLLECT_INTERVAL_SEC"})

    @override_settings(SMARTSHEET_TOKEN="")
    def test_same_config_failure_updates_latest_row(self):
        first, _ = self.run_cycle()
        first_finished = first["smartsheet"].finished_at
        second, _ = self.run_cycle(NOW + timedelta(seconds=20))
        failed = CollectRun.objects.filter(tool="smartsheet", status="failed")
        self.assertEqual(failed.count(), 1)
        self.assertEqual(second["smartsheet"].id, first["smartsheet"].id)
        self.assertGreater(failed.get().finished_at, first_finished)
        self.assertEqual(failed.get().error, "설정 없음: SMARTSHEET_TOKEN")
        self.assertEqual(CollectRun.objects.filter(tool="jira").count(), 3)

    def test_different_config_failure_inserts_new_row(self):
        with override_settings(SMARTSHEET_TOKEN=""):
            self.run_cycle()
        with override_settings(SMARTSHEET_WORKSPACES="x"):
            self.run_cycle(NOW + timedelta(seconds=20))
        self.assertEqual(
            list(CollectRun.objects.filter(tool="smartsheet", status="failed").order_by("started_at")
                 .values_list("error", flat=True)),
            ["설정 없음: SMARTSHEET_TOKEN", "설정 형식 오류: SMARTSHEET_WORKSPACES"],
        )

    @override_settings(SMARTSHEET_TOKEN="")
    def test_config_failure_after_other_failure_inserts_new_row(self):
        make_run("smartsheet", "incremental", "failed", NOW - timedelta(seconds=20))
        self.run_cycle()
        self.assertEqual(CollectRun.objects.filter(tool="smartsheet", status="failed").count(), 2)


@collect_settings
@without_fill
class FullBackoffTests(PostgresTestCase):
    def kinds(self, runs):
        return sorted((run.tool, run.kind, run.status) for run in runs)

    def fail_smartsheet_full(self, now):
        with FakeRemote() as remote, mock.patch.object(runner.full_jira, "run", return_value=None):
            remote.queue("/2.0/users", reply(500))
            return runner.run_once(now)

    def test_failed_full_with_base_time_runs_incremental_for_thirty_minutes(self):
        make_run("smartsheet", "incremental", "ok", NOW - timedelta(minutes=1))
        make_run("jira", "full", "ok", NOW - timedelta(minutes=1))
        with override_settings(COLLECT_DAILY_AT="00:00"):
            self.assertEqual(self.kinds(self.fail_smartsheet_full(NOW))[1], ("smartsheet", "full", "failed"))
            with FakeRemote():
                runs = runner.run_once(NOW + runner.FULL_RETRY_AFTER - timedelta(seconds=1))
            self.assertIn(("smartsheet", "incremental", "ok"), self.kinds(runs))
            with FakeRemote(), mock.patch.object(runner.full_smartsheet, "run", return_value=None):
                runs = runner.run_once(NOW + runner.FULL_RETRY_AFTER)
            self.assertIn(("smartsheet", "full", "ok"), self.kinds(runs))

    def test_failed_first_full_without_base_time_waits(self):
        self.fail_smartsheet_full(NOW)
        with FakeRemote() as remote:
            runs = runner.run_once(NOW + timedelta(minutes=10))
        self.assertEqual([run.tool for run in runs], ["jira"])
        self.assertFalse(any("smartsheet" in url for _, url, _, _ in remote.requests))
        self.assertEqual(CollectRun.objects.filter(tool="smartsheet").count(), 1)

    def test_backoff_constant_is_thirty_minutes(self):
        self.assertEqual(runner.FULL_RETRY_AFTER, timedelta(minutes=30))

    def test_config_failure_does_not_start_backoff(self):
        with override_settings(SMARTSHEET_TOKEN=""), FakeRemote(), mock.patch.object(runner.full_jira, "run", return_value=None):
            runner.run_once(NOW)
        with FakeRemote(), mock.patch.object(runner.full_smartsheet, "run", return_value=None):
            runs = runner.run_once(NOW + timedelta(seconds=20))
        self.assertIn(("smartsheet", "full", "ok"), self.kinds(runs))


@collect_settings
@without_fill
class FullRunTests(PostgresTestCase):
    def test_first_run_does_full_for_both_tools(self):
        with FakeRemote(), mock.patch.object(runner.full_jira, "run", return_value=None):
            runs = runner.run_once(NOW)
        self.assertEqual(
            sorted((run.tool, run.kind, run.status, run.error) for run in runs),
            [
                ("jira", "full", "ok", None),
                ("smartsheet", "full", "ok", None),
            ],
        )
        self.assertEqual(CollectRun.objects.filter(status="running").count(), 0)

    def test_full_hook_receives_api_and_now(self):
        with FakeRemote(), mock.patch.object(runner.full_jira, "run", return_value=None) as full_jira_run, \
                mock.patch.object(runner.full_smartsheet, "run", return_value=None) as full_smartsheet_run:
            runs = runner.run_once(NOW)
        self.assertEqual(sorted((run.tool, run.kind, run.status) for run in runs),
                         [("jira", "full", "ok"), ("smartsheet", "full", "ok")])
        jira_api, jira_now = full_jira_run.call_args.args
        self.assertIsInstance(jira_api, runner.JiraApi)
        self.assertEqual(jira_now, NOW)
        self.assertIsInstance(full_smartsheet_run.call_args.args[0], runner.SmartsheetApi)

    def test_cycle_with_ok_full_runs_cleanup(self):
        with FakeRemote() as remote, mock.patch.object(runner.full_jira, "run", return_value=None), \
                mock.patch.object(runner.cleanup, "cleanup") as cleanup:
            remote.queue("/2.0/users", reply(500))
            runs = runner.run_once(NOW)
        self.assertEqual(sorted((run.tool, run.kind, run.status) for run in runs),
                         [("jira", "full", "ok"), ("smartsheet", "full", "failed")])
        cleanup.assert_called_once_with(NOW)

    def test_cycle_without_ok_full_skips_cleanup(self):
        seed_runs()
        with FakeRemote(), mock.patch.object(runner.cleanup, "cleanup") as cleanup:
            runs = runner.run_once(NOW)
        self.assertEqual({run.kind for run in runs}, {"incremental"})
        cleanup.assert_not_called()

    def test_cycle_with_only_failed_full_skips_cleanup(self):
        with FakeRemote(), mock.patch.object(runner.full_jira, "run", side_effect=ApiCallError(500, "GET", "/x")), \
                mock.patch.object(runner.full_smartsheet, "run", side_effect=ApiCallError(500, "GET", "/x")), \
                mock.patch.object(runner.cleanup, "cleanup") as cleanup:
            runs = runner.run_once(NOW)
        self.assertEqual({(run.kind, run.status) for run in runs}, {("full", "failed")})
        cleanup.assert_not_called()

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
        with mock.patch.object(runner, "run_once", side_effect=[RuntimeError("boom"), None]) as run_once:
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
        with FakeRemote(), mock.patch("django.utils.timezone.now", return_value=NOW):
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

    @override_settings(COLLECT_INTERVAL_SEC="abc")
    def test_loop_with_bad_interval_keeps_running_on_default(self):
        with mock.patch.object(runner, "loop") as loop, self.assertLogs("usage.management.commands.collect", "ERROR"):
            call_command("collect", "--loop", stdout=StringIO())
        loop.assert_called_once_with(20)

    def test_loop_uses_interval(self):
        with mock.patch.object(runner, "loop") as loop:
            call_command("collect", "--loop", stdout=StringIO())
        loop.assert_called_once_with(20)
