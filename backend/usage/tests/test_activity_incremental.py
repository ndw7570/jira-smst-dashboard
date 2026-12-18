from datetime import date, datetime, timedelta, timezone
from unittest import mock

from django.test import override_settings

from usage.models import Activity, CollectRun
from usage.services import incremental, runner
from usage.services.smartsheet_api import SmartsheetApi
from usage.services.http import Http
from usage.services.settings_view import collect_config
from usage.services.upsert_smartsheet import ReportShapeError
from usage.tests.base import PostgresTestCase
from usage.tests.fake_remote import NOW, SS_BASE, FakeRemote, collect_settings, seed_runs, without_fill


def rows_of(tool):
    return sorted(Activity.objects.filter(tool=tool).values_list("user_key", "item_id", "unit_id", "day"))


def edit_row(remote, row_id, modifier=None, modified_at=None, created_by=None, created_at=None):
    report = remote.reports["301"]
    row = next(item for item in report["rows"] if item["id"] == row_id)
    for cell in row["cells"]:
        if cell["virtualColumnId"] == 9102 and modifier is not None:
            cell["objectValue"]["email"] = modifier
        if cell["virtualColumnId"] == 9103 and created_by is not None:
            cell["objectValue"]["email"] = created_by
    if modified_at is not None:
        row["modifiedAt"] = modified_at
    if created_at is not None:
        row["createdAt"] = created_at


def new_issue(remote, created):
    fields = remote.jira_pages[0]["issues"][0]["fields"]
    fields["created"] = created


@collect_settings
@without_fill
class JiraActivityTests(PostgresTestCase):
    def setUp(self):
        seed_runs(datetime(2026, 12, 16, 15, 0, tzinfo=timezone.utc))

    def test_new_issue_records_reporter(self):
        with FakeRemote() as remote:
            new_issue(remote, "2026-12-16T15:30:00.000+0000")
            runner.run_once(NOW)
        self.assertEqual(rows_of("jira"), [("acc-kim", 10068, 10001, date(2026, 12, 17))])

    def test_assignee_change_records_nothing(self):
        with FakeRemote():
            runner.run_once(NOW)
        self.assertEqual(rows_of("jira"), [])

    def test_same_reply_twice_same_rows(self):
        with FakeRemote() as remote:
            new_issue(remote, "2026-12-17T09:00:00.000+0900")
            runner.run_once(NOW)
            first = rows_of("jira")
            runner.run_once(NOW + timedelta(seconds=20))
        self.assertEqual(len(first), 1)
        self.assertEqual(rows_of("jira"), first)

    def test_app_reporter_recorded(self):
        with FakeRemote() as remote:
            new_issue(remote, "2026-12-17T09:00:00.000+0900")
            reporter = remote.jira_pages[0]["issues"][0]["fields"]["reporter"]
            reporter["accountType"] = "app"
            reporter["accountId"] = "acc-bot"
            runner.run_once(NOW)
        self.assertEqual(rows_of("jira"), [("acc-bot", 10068, 10001, date(2026, 12, 17))])

    def test_issue_without_reporter_records_nothing(self):
        with FakeRemote() as remote:
            new_issue(remote, "2026-12-17T09:00:00.000+0900")
            remote.jira_pages[0]["issues"][0]["fields"]["reporter"] = None
            runner.run_once(NOW)
        self.assertEqual(rows_of("jira"), [])


@collect_settings
@without_fill
class SmartsheetActivityTests(PostgresTestCase):
    def setUp(self):
        seed_runs()

    def test_changed_row_records_modifier_only_when_created_is_old(self):
        with FakeRemote():
            runner.run_once(NOW)
        self.assertEqual(rows_of("smartsheet"), [("hong@example.com", 8001, 3333, date(2026, 12, 17))])

    def test_ss_email_lowercased(self):
        with FakeRemote() as remote:
            edit_row(remote, 8001, modifier="HONG@Example.COM")
            runner.run_once(NOW)
        self.assertEqual(rows_of("smartsheet")[0][0], "hong@example.com")

    def test_creator_recorded_when_created_after_base(self):
        with FakeRemote() as remote:
            edit_row(remote, 8001, created_at="2026-12-17T01:10:00Z")
            runner.run_once(NOW)
        self.assertEqual(
            rows_of("smartsheet"),
            [("hong@example.com", 8001, 3333, date(2026, 12, 17)), ("kim@example.com", 8001, 3333, date(2026, 12, 17))],
        )

    def test_ss_same_day_twice_one_row(self):
        with FakeRemote() as remote:
            runner.run_once(NOW)
            edit_row(remote, 8001, modified_at="2026-12-17T01:40:00Z")
            runner.run_once(NOW + timedelta(minutes=15))
        self.assertEqual(len(rows_of("smartsheet")), 1)

    def test_ss_two_days_two_rows(self):
        with FakeRemote() as remote:
            runner.run_once(NOW)
            edit_row(remote, 8001, modified_at="2026-12-18T01:40:00Z")
            later = NOW + timedelta(days=1)
            seed_runs(later - timedelta(minutes=1))
            runner.run_once(later)
        self.assertEqual([row[3] for row in rows_of("smartsheet")], [date(2026, 12, 17), date(2026, 12, 18)])

    def test_ss_modifier_change_keeps_old(self):
        with FakeRemote() as remote:
            runner.run_once(NOW)
            edit_row(remote, 8001, modifier="lee@example.com", modified_at="2026-12-17T01:40:00Z")
            runner.run_once(NOW + timedelta(minutes=15))
        self.assertEqual([row[0] for row in rows_of("smartsheet")], ["hong@example.com", "lee@example.com"])

    def test_ss_report3_only_row_no_activity(self):
        with FakeRemote():
            runner.run_once(NOW)
        self.assertNotIn(8004, [row[1] for row in rows_of("smartsheet")])

    def test_ss_full_since_none_uses_backfill(self):
        with FakeRemote() as remote:
            edit_row(remote, 8002, modified_at="2026-12-13T14:59:00Z")
            edit_row(remote, 8001, modified_at="2026-12-13T15:00:00Z")
            api = SmartsheetApi(Http(SS_BASE, {}))
            with override_settings(ACTIVITY_BACKFILL_DAYS=3):
                incremental.apply_reports(api, collect_config(), None, NOW)
        self.assertEqual([row[1] for row in rows_of("smartsheet")], [8001])
        self.assertEqual({row[3] for row in rows_of("smartsheet")}, {date(2026, 12, 14)})

    def test_activity_rolls_back_with_run(self):
        with FakeRemote(), mock.patch.object(incremental, "apply_assignees", side_effect=ReportShapeError("칸 없음")):
            runs = runner.run_once(NOW)
        failed = [run for run in runs if run.tool == "smartsheet"][0]
        self.assertEqual(failed.status, CollectRun.Status.FAILED)
        self.assertEqual(Activity.objects.count(), 0)
