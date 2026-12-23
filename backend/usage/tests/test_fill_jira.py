from datetime import date, timedelta
from unittest import mock

from django.test import override_settings

from usage.models import Activity, CollectRun, JiraIssue
from usage.services import fill_jira, runner, status
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_jira_user, make_run
from usage.tests.fake_remote import NOW, collect_settings
from usage.tests.test_full_jira import FullRemote, person, raw_issue

TODAY = date(2026, 12, 17)
CYCLE = timedelta(seconds=20)


def two_people_remote():
    remote = FullRemote()
    remote.assignable_people = {"P01": [person("acc-hong"), person("acc-kim")], "P02": []}
    return remote


def activity_rows():
    return set(Activity.objects.values_list("user_key", "item_id", "unit_id", "day"))


def run_cycle(remote, now=NOW):
    with remote, mock.patch.object(runner.full_smartsheet, "run", return_value=None), \
            mock.patch.object(runner.incremental, "run_smartsheet"):
        return runner.run_once(now)


def fill_runs(runs):
    return [run for run in runs if run.kind == CollectRun.Kind.FILL]


def jira_full_ok(started_at=NOW):
    return make_run("jira", "full", "ok", started_at)


def fill_ok(day):
    return CollectRun.objects.create(
        tool="jira", kind="fill", status="ok", started_at=NOW - timedelta(days=1), fill_day=day,
    )


@collect_settings
class FillCycleTests(PostgresTestCase):
    def test_updated_by_jql(self):
        self.assertEqual(
            fill_jira.updated_by_jql("acc-hong", date(2026, 12, 5)),
            'issue in updatedBy("acc-hong", "2026/12/05", "2026/12/05")',
        )

    @override_settings(ACTIVITY_BACKFILL_DAYS=3)
    def test_first_cycles_fill_one_day_each_most_recent_first(self):
        remote = two_people_remote()
        remote.updated_by = {
            ("acc-hong", "2026/12/14"): [raw_issue(901, NOW - timedelta(days=3))],
            ("acc-kim", "2026/12/16"): [raw_issue(902, NOW - timedelta(days=1), project=(10002, "P02"))],
        }
        with self.assertLogs("usage.services.fill_jira", "INFO") as logs:
            runs = run_cycle(remote)
        full = next(run for run in runs if run.tool == "jira" and run.kind == "full")
        self.assertEqual(full.status, "ok")
        fill = fill_runs(runs)
        self.assertEqual([(run.tool, run.status, run.fill_day) for run in fill], [("jira", "ok", date(2026, 12, 16))])
        self.assertEqual(remote.updated_by_calls(), [("acc-hong", "2026/12/16"), ("acc-kim", "2026/12/16")])
        self.assertEqual(fill[0].api_calls, 2)
        self.assertTrue(all(len(body["fields"]) == 12 for body in remote.jql_requests()))
        self.assertIn("INFO:usage.services.fill_jira:updatedBy 2026-12-16: 2명 1건", logs.output)
        days = []
        for cycle in (1, 2, 3):
            later = two_people_remote()
            later.updated_by = remote.updated_by
            runs = run_cycle(later, NOW + CYCLE * cycle)
            days.append([run.fill_day for run in fill_runs(runs)])
        self.assertEqual(days, [[date(2026, 12, 15)], [date(2026, 12, 14)], []])
        self.assertEqual(activity_rows(), {
            ("acc-hong", 901, 10001, date(2026, 12, 14)),
            ("acc-kim", 902, 10002, date(2026, 12, 16)),
        })

    def test_no_fill_before_first_ok_full(self):
        make_jira_user("acc-hong", "홍")
        make_run("jira", "full", "failed", NOW - timedelta(hours=1))
        self.assertEqual(fill_jira.days_to_fill(TODAY), [])
        self.assertIsNone(fill_jira.next_day(NOW))

    @override_settings(ACTIVITY_BACKFILL_DAYS=3)
    def test_gap_filled_before_older_days(self):
        jira_full_ok(NOW - timedelta(days=1))
        fill_ok(date(2026, 12, 16))
        fill_ok(date(2026, 12, 14))
        self.assertEqual(fill_jira.days_to_fill(TODAY), [date(2026, 12, 15), date(2026, 12, 13)])

    @override_settings(ACTIVITY_BACKFILL_DAYS=3)
    def test_new_yesterday_first_after_midnight(self):
        jira_full_ok(NOW - timedelta(days=1))
        for day in (13, 14, 15, 16):
            fill_ok(date(2026, 12, day))
        self.assertEqual(fill_jira.next_day(NOW), None)
        self.assertEqual(fill_jira.next_day(NOW + timedelta(days=1)), date(2026, 12, 17))

    @override_settings(ACTIVITY_BACKFILL_DAYS=3)
    def test_failed_fill_day_retried(self):
        jira_full_ok(NOW - timedelta(days=1))
        CollectRun.objects.create(
            tool="jira", kind="fill", status="failed", started_at=NOW - timedelta(hours=2), fill_day=date(2026, 12, 16),
        )
        self.assertEqual(fill_jira.next_day(NOW), date(2026, 12, 16))

    def test_target_people_atlassian_active_alive(self):
        make_jira_user("acc-app", "앱", account_type="app", assignable=False)
        make_jira_user("acc-off", "비활성", active=False, assignable=False)
        make_jira_user("acc-free", "배정 불가", assignable=False)
        make_jira_user("acc-hong", "홍")
        self.assertEqual(fill_jira.target_people(), ["acc-free", "acc-hong"])

    def test_unknown_issue_upserted(self):
        make_jira_user("acc-hong", "홍")
        remote = FullRemote()
        remote.updated_by = {
            ("acc-hong", "2026/12/16"): [raw_issue(950, NOW - timedelta(days=1), project=(10003, "P03"))],
        }
        with remote:
            fill_jira.run(runner.JiraApi(runner.jira_http(runner.collect_config())), date(2026, 12, 16))
        self.assertEqual(JiraIssue.objects.get(id=950).project_id, 10003)
        self.assertEqual(activity_rows(), {("acc-hong", 950, 10003, date(2026, 12, 16))})


@collect_settings
@override_settings(ACTIVITY_BACKFILL_DAYS=3)
class FillFailureTests(PostgresTestCase):
    def test_second_person_500_keeps_first_person_and_refill_does_not_duplicate(self):
        remote = two_people_remote()
        remote.updated_by = {
            ("acc-hong", "2026/12/16"): [raw_issue(901, NOW - timedelta(days=1))],
            ("acc-kim", "2026/12/16"): [raw_issue(902, NOW - timedelta(days=1))],
        }
        remote.failing = {("acc-kim", "2026/12/16")}
        runs = run_cycle(remote)
        full = next(run for run in runs if run.kind == "full" and run.tool == "jira")
        self.assertEqual(full.status, "ok")
        [fill] = fill_runs(runs)
        self.assertEqual((fill.status, fill.fill_day), ("failed", date(2026, 12, 16)))
        self.assertEqual(fill.error, "HTTP 500 POST /rest/api/3/search/jql")
        self.assertEqual(activity_rows(), {("acc-hong", 901, 10001, date(2026, 12, 16))})
        remote.failing = set()
        later = NOW + fill_jira.FILL_RETRY_AFTER + CYCLE
        [refill] = fill_runs(run_cycle(remote, later))
        self.assertEqual((refill.status, refill.fill_day), ("ok", date(2026, 12, 16)))
        self.assertEqual(activity_rows(), {
            ("acc-hong", 901, 10001, date(2026, 12, 16)),
            ("acc-kim", 902, 10001, date(2026, 12, 16)),
        })

    def test_failed_fill_pauses_thirty_minutes_while_incremental_runs(self):
        remote = two_people_remote()
        remote.failing = {("acc-kim", "2026/12/16")}
        run_cycle(remote)
        retry = two_people_remote()
        runs = run_cycle(retry, NOW + CYCLE)
        jira = [(run.kind, run.status) for run in runs if run.tool == "jira"]
        self.assertEqual(jira, [("incremental", "ok")])
        self.assertEqual(retry.updated_by_calls(), [])
        self.assertTrue(fill_jira.fill_backing_off(NOW + fill_jira.FILL_RETRY_AFTER - CYCLE))
        self.assertFalse(fill_jira.fill_backing_off(NOW + fill_jira.FILL_RETRY_AFTER + CYCLE))

    def test_fill_failure_does_not_back_off_full(self):
        remote = two_people_remote()
        remote.failing = {("acc-kim", "2026/12/16")}
        run_cycle(remote)
        self.assertFalse(runner.full_backing_off("jira", NOW + CYCLE))

    def test_fill_run_is_not_incremental_base_time(self):
        jira_full_ok(NOW - timedelta(days=1))
        fill_ok(date(2026, 12, 16))
        self.assertEqual(runner.base_time("jira"), NOW - timedelta(days=1))

    def test_no_fill_when_jira_config_missing(self):
        jira_full_ok(NOW - timedelta(days=1))
        with override_settings(JIRA_API_TOKEN=""):
            runs = run_cycle(two_people_remote())
        self.assertEqual(fill_runs(runs), [])

    def test_failed_fill_does_not_change_collect_state(self):
        jira_full_ok(NOW - timedelta(minutes=1))
        CollectRun.objects.create(
            tool="jira", kind="fill", status="failed", started_at=NOW, fill_day=date(2026, 12, 16),
        )
        state = status.tool_state("jira", NOW)
        self.assertIsNone(state["stale"])
        self.assertEqual(state["last_run"]["kind"], "full")
