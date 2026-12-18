from datetime import datetime, timedelta, timezone

from usage.models import CollectRun, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet, SsUser
from usage.services import runner
from usage.services.incremental import jira_jql
from usage.services.upsert_smartsheet import columns_of
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_jira_user, make_ss_user
from usage.tests.fake_remote import (
    BASE_TIME, JIRA_TOKEN, NOW, SS_TOKEN, FakeRemote, capture, collect_settings, fixture, reply, seed_runs,
    without_fill, writes_to,
)


def issue_rows():
    return {row["id"]: row for row in JiraIssue.objects.values()}


def ss_rows():
    return {row["id"]: row for row in SsRow.objects.values()}


@collect_settings
@without_fill
class IncrementalCycleTests(PostgresTestCase):
    def setUp(self):
        seed_runs()

    def test_first_cycle_saves_issues_rows_and_people(self):
        with FakeRemote():
            runs = runner.run_once(NOW)
        self.assertEqual(
            sorted((run.tool, run.kind, run.status) for run in runs),
            [("jira", "incremental", "ok"), ("smartsheet", "incremental", "ok")],
        )
        self.assertEqual(sorted(issue_rows()), [10068, 10069, 10070])
        issue = JiraIssue.objects.get(id=10068)
        self.assertEqual(issue.project_id, 10001)
        self.assertEqual(issue.assignee_id, "acc-hong")
        self.assertEqual(issue.reporter_id, "acc-kim")
        self.assertEqual(issue.updated_at, datetime(2026, 12, 17, 1, 21, 33, tzinfo=timezone.utc))
        self.assertEqual(issue.created_at, datetime(2026, 12, 1, 0, 0, tzinfo=timezone.utc))
        self.assertEqual(issue.status_category, "indeterminate")
        self.assertEqual(issue.status_changed_at, datetime(2026, 12, 10, 5, 0, tzinfo=timezone.utc))
        project = JiraProject.objects.get(id=10001)
        self.assertEqual((project.key, project.name), ("ABC", "샘플 스페이스"))
        self.assertEqual(set(JiraUser.objects.values_list("account_id", flat=True)), {"acc-hong", "acc-kim"})
        self.assertEqual(sorted(ss_rows()), [8001, 8003, 8004])
        row = SsRow.objects.get(id=8001)
        self.assertEqual(row.sheet_id, 3333)
        self.assertEqual(row.modifier_id, "hong@example.com")
        self.assertEqual(row.creator_id, "kim@example.com")
        self.assertEqual(row.modified_at, datetime(2026, 12, 17, 1, 29, tzinfo=timezone.utc))
        self.assertEqual(row.created_at, datetime(2026, 12, 2, 1, 0, tzinfo=timezone.utc))
        self.assertEqual(row.status, "In Progress")
        self.assertEqual(SsSheet.objects.get(id=3333).name, "샘플 시트")
        self.assertEqual(SsSheet.objects.get(id=4444).name, "다른 시트")

    def test_jql_reads_relative_minutes_with_two_minute_overlap(self):
        with FakeRemote() as remote:
            runner.run_once(NOW)
        first = remote.jql_requests()[0]
        self.assertEqual(first["jql"], "updated >= -32m ORDER BY updated ASC")

    def test_jql_minutes_round_up(self):
        self.assertEqual(jira_jql(BASE_TIME, BASE_TIME + timedelta(seconds=61)), "updated >= -4m ORDER BY updated ASC")

    def test_unchanged_second_cycle_writes_nothing(self):
        with FakeRemote():
            runner.run_once(NOW)
        before_issues, before_rows = issue_rows(), ss_rows()
        runs_before = CollectRun.objects.count()
        with FakeRemote(), capture() as queries:
            runs = runner.run_once(NOW + timedelta(seconds=20))
        self.assertEqual(writes_to(["jira_issue", "ss_row"], queries.captured_queries), [])
        self.assertEqual(issue_rows(), before_issues)
        self.assertEqual(ss_rows(), before_rows)
        self.assertEqual(CollectRun.objects.count(), runs_before + 2)
        self.assertEqual(sorted((run.tool, run.status) for run in runs), [("jira", "ok"), ("smartsheet", "ok")])

    def test_changed_updated_changes_only_that_column(self):
        with FakeRemote():
            runner.run_once(NOW)
        before = issue_rows()
        with FakeRemote() as remote:
            remote.jira_pages[0]["issues"][0]["fields"]["updated"] = "2026-12-17T10:31:00.000+0900"
            runner.run_once(NOW + timedelta(seconds=20))
        after = issue_rows()
        self.assertEqual(after[10068]["updated_at"], datetime(2026, 12, 17, 1, 31, tzinfo=timezone.utc))
        self.assertEqual({**after[10068], "updated_at": before[10068]["updated_at"]}, before[10068])
        self.assertEqual({k: v for k, v in after.items() if k != 10068}, {k: v for k, v in before.items() if k != 10068})

    def test_429_twice_then_ok_counts_retries(self):
        with FakeRemote() as remote:
            remote.queue("/search/jql", reply(429, headers={"Retry-After": "0"}), reply(429, headers={"Retry-After": "0"}))
            runs = runner.run_once(NOW)
        jira = next(run for run in runs if run.tool == "jira")
        self.assertEqual(jira.status, "ok")
        self.assertEqual(jira.api_calls, 4)
        smartsheet = next(run for run in runs if run.tool == "smartsheet")
        self.assertEqual(smartsheet.api_calls, 3)

    def test_server_error_fails_one_tool_only(self):
        with FakeRemote() as remote:
            remote.queue("/search/jql", reply(500))
            runs = runner.run_once(NOW)
        jira = CollectRun.objects.get(pk=next(run.pk for run in runs if run.tool == "jira"))
        smartsheet = CollectRun.objects.get(pk=next(run.pk for run in runs if run.tool == "smartsheet"))
        self.assertEqual(jira.status, "failed")
        self.assertEqual(jira.error, "HTTP 500 POST /rest/api/3/search/jql")
        self.assertIsNotNone(jira.finished_at)
        self.assertEqual(jira.api_calls, 1)
        for secret in (JIRA_TOKEN, SS_TOKEN, "BODY-SECRET", "Authorization", "Basic"):
            self.assertNotIn(secret, jira.error)
        self.assertEqual(smartsheet.status, "ok")
        self.assertEqual(JiraIssue.objects.count(), 0)

    def test_smartsheet_error_keeps_endpoint_only(self):
        with FakeRemote() as remote:
            remote.queue("/reports/302", reply(503))
            runs = runner.run_once(NOW)
        smartsheet = next(run for run in runs if run.tool == "smartsheet")
        self.assertEqual(smartsheet.status, "failed")
        self.assertEqual(smartsheet.error, "HTTP 503 GET /reports/{id}")
        self.assertNotIn(SS_TOKEN, smartsheet.error)
        self.assertEqual(SsRow.objects.count(), 0)

    def test_uppercase_emails_stored_lowercase(self):
        with FakeRemote() as remote:
            remote.jira_pages[0]["issues"][0]["fields"]["assignee"]["emailAddress"] = "HONG@Example.COM"
            runner.run_once(NOW)
        self.assertEqual(JiraUser.objects.get(account_id="acc-hong").email, "hong@example.com")
        self.assertTrue(SsUser.objects.filter(email="hong@example.com").exists())
        self.assertFalse(SsUser.objects.filter(email="HONG@Example.com").exists())
        self.assertEqual(
            SsRow.objects.get(id=8001).assignees,
            [{"email": "hong@example.com", "name": "홍길동"}, {"email": "kim@example.com", "name": "김철수"}],
        )

    def test_existing_person_becomes_inactive_and_keeps_assignable(self):
        make_jira_user("acc-hong", "옛 이름", "old@example.com", active=True, assignable=True)
        with FakeRemote() as remote:
            for page in remote.jira_pages:
                for issue in page["issues"]:
                    issue["fields"]["assignee"]["active"] = False
            runner.run_once(NOW)
        person = JiraUser.objects.get(account_id="acc-hong")
        self.assertFalse(person.active)
        self.assertTrue(person.assignable)
        self.assertEqual(person.display_name, "홍길동")
        self.assertEqual(person.email, "hong@example.com")

    def test_deleted_person_seen_as_assignee_is_revived(self):
        JiraUser.objects.filter(pk=make_jira_user("acc-hong", "홍길동").pk).update(is_deleted=True)
        with FakeRemote():
            runner.run_once(NOW)
        self.assertFalse(JiraUser.objects.get(account_id="acc-hong").is_deleted)

    def test_deleted_project_seen_again_is_revived(self):
        JiraProject.objects.create(id=10001, key="ABC", name="샘플 스페이스", is_deleted=True)
        with FakeRemote():
            runner.run_once(NOW)
        self.assertFalse(JiraProject.objects.get(id=10001).is_deleted)

    def test_person_without_email_is_null(self):
        with FakeRemote() as remote:
            for page in remote.jira_pages:
                for issue in page["issues"]:
                    del issue["fields"]["reporter"]["emailAddress"]
            runner.run_once(NOW)
        self.assertIsNone(JiraUser.objects.get(account_id="acc-kim").email)

    def test_app_account_assignee_saved_as_app(self):
        with FakeRemote() as remote:
            assignee = remote.jira_pages[1]["issues"][0]["fields"]["assignee"]
            assignee.update(accountId="acc-app", displayName="자동화 앱", accountType="app")
            del assignee["emailAddress"]
            runner.run_once(NOW)
        app = JiraUser.objects.get(account_id="acc-app")
        self.assertEqual(app.account_type, "app")
        self.assertEqual(JiraIssue.objects.get(id=10070).assignee_id, "acc-app")

    def test_unassigned_issue_has_no_assignee(self):
        with FakeRemote() as remote:
            remote.jira_pages[1]["issues"][0]["fields"]["assignee"] = None
            runner.run_once(NOW)
        self.assertIsNone(JiraIssue.objects.get(id=10070).assignee_id)

    def test_risk_and_assignee_reports_do_not_touch_report30_columns(self):
        with FakeRemote():
            runner.run_once(NOW)
        shared = SsRow.objects.get(id=8001)
        self.assertEqual(shared.modifier_id, "hong@example.com")
        self.assertEqual(shared.modified_at, datetime(2026, 12, 17, 1, 29, tzinfo=timezone.utc))
        self.assertTrue(shared.is_risk)
        self.assertEqual(
            (shared.risk_title, shared.risk_status, shared.risk_note, shared.risk_assignee),
            ("작업 하나", "Open", "일정 지연 우려", "홍길동"),
        )
        risk_only = SsRow.objects.get(id=8003)
        self.assertIsNone(risk_only.modifier_id)
        self.assertEqual(risk_only.modified_at, datetime(2026, 10, 5, 1, 0, tzinfo=timezone.utc))
        self.assertEqual(risk_only.status, "Done")
        assignee_only = SsRow.objects.get(id=8004)
        self.assertIsNone(assignee_only.modifier_id)
        self.assertEqual(assignee_only.modified_at, datetime(2026, 10, 20, 1, 0, tzinfo=timezone.utc))
        self.assertEqual(assignee_only.assignees, [{"email": "", "name": "외부인"}])

    def test_existing_row_modifier_survives_reports_2_and_3(self):
        sheet = SsSheet.objects.create(id=4444, name="다른 시트")
        lee = make_ss_user("lee@example.com", "이영희")
        SsRow.objects.create(
            id=8003, sheet=sheet, modifier=lee, modified_at=datetime(2026, 12, 16, tzinfo=timezone.utc),
        )
        with FakeRemote():
            runner.run_once(NOW)
        row = SsRow.objects.get(id=8003)
        self.assertEqual(row.modifier_id, "lee@example.com")
        self.assertEqual(row.modified_at, datetime(2026, 12, 16, tzinfo=timezone.utc))
        self.assertTrue(row.is_risk)

    def test_report30_skips_rows_older_than_base_minus_two_minutes(self):
        with FakeRemote():
            runner.run_once(NOW)
        self.assertFalse(SsRow.objects.filter(id=8002).exists())

    def test_row_dropped_from_risk_report_turns_false(self):
        with FakeRemote():
            runner.run_once(NOW)
        with FakeRemote() as remote:
            remote.reports["302"]["rows"] = remote.reports["302"]["rows"][:1]
            runner.run_once(NOW + timedelta(seconds=20))
        self.assertTrue(SsRow.objects.get(id=8001).is_risk)
        self.assertFalse(SsRow.objects.get(id=8003).is_risk)

    def test_deleted_smartsheet_person_seen_as_modifier_is_revived(self):
        make_ss_user("hong@example.com", "홍길동")
        SsUser.objects.filter(email="hong@example.com").update(is_deleted=True)
        with FakeRemote():
            runner.run_once(NOW)
        self.assertFalse(SsUser.objects.get(email="hong@example.com").is_deleted)

    def test_new_sheet_and_emails_registered(self):
        with FakeRemote():
            runner.run_once(NOW)
        self.assertEqual(SsSheet.objects.get(id=5555).name, "세 번째 시트")
        self.assertEqual(SsUser.objects.get(email="kim@example.com").name, "김철수")

    def test_long_free_text_cells_are_stored(self):
        long_text = "가" * 5000
        with FakeRemote() as remote:
            for report_id in ("301", "302"):
                for cell in remote.reports[report_id]["rows"][0]["cells"]:
                    if cell["virtualColumnId"] not in (9101, 9201, 9102, 9103):
                        cell["value"] = cell["displayValue"] = long_text
            runs = runner.run_once(NOW)
        self.assertEqual(next(run for run in runs if run.tool == "smartsheet").status, "ok")
        row = SsRow.objects.get(id=8001)
        self.assertEqual(row.status, long_text)
        self.assertEqual(
            (row.risk_title, row.risk_status, row.risk_note, row.risk_assignee), (long_text,) * 4,
        )

    def test_renamed_sheet_name_is_updated(self):
        SsSheet.objects.create(id=3333, name="옛 이름")
        with FakeRemote():
            runner.run_once(NOW)
        self.assertEqual(SsSheet.objects.get(id=3333).name, "샘플 시트")

    def assert_missing_column_fails(self, report_id, virtual_id, expected_error):
        with FakeRemote():
            runner.run_once(NOW)
        before = ss_rows()
        with FakeRemote() as remote, capture() as queries:
            columns = remote.reports[report_id]["columns"]
            remote.reports[report_id]["columns"] = [c for c in columns if c["virtualId"] != virtual_id]
            runs = runner.run_once(NOW + timedelta(seconds=20))
        smartsheet = next(run for run in runs if run.tool == "smartsheet")
        self.assertEqual(smartsheet.status, "failed")
        self.assertEqual(smartsheet.error, expected_error)
        self.assertEqual(writes_to(["ss_row", "ss_sheet", "ss_user"], queries.captured_queries), [])
        self.assertEqual(ss_rows(), before)
        self.assertEqual(next(run for run in runs if run.tool == "jira").status, "ok")

    def test_report30_missing_columns_fail_without_writes(self):
        for virtual_id, name in ((9101, "sheet_name"), (9102, "modified_by"), (9103, "created_by"), (9104, "status")):
            with self.subTest(name):
                self.assert_missing_column_fails("301", virtual_id, f"SMARTSHEET_REPORT_30D 칸 없음: {name}")

    def test_risk_report_missing_columns_fail_without_writes(self):
        cases = ((9201, "sheet_name"), (9202, "primary"), (9203, "ro_status"), (9204, "ro_desc"), (9205, "assigned"))
        for virtual_id, name in cases:
            with self.subTest(name):
                self.assert_missing_column_fails("302", virtual_id, f"SMARTSHEET_REPORT_RISK 칸 없음: {name}")

    def test_assignee_report_missing_columns_fail_without_writes(self):
        for virtual_id, name in ((9301, "sheet_name"), (9302, "assigned")):
            with self.subTest(name):
                self.assert_missing_column_fails("303", virtual_id, f"SMARTSHEET_REPORT_90D 칸 없음: {name}")


class ColumnMapTests(PostgresTestCase):
    def test_finds_columns_by_rule(self):
        cols = columns_of(fixture("ss_report_risk"))
        self.assertEqual(cols.sheet_name, 9201)
        self.assertEqual(cols.primary, 9202)
        self.assertEqual(cols.ro_status, 9203)
        self.assertEqual(cols.ro_desc, 9204)
        self.assertEqual(cols.assigned, 9205)
        self.assertEqual(cols.status, 9206)
        self.assertIsNone(cols.modified_by)

    def test_system_columns(self):
        cols = columns_of(fixture("ss_report_30d"))
        self.assertEqual((cols.modified_by, cols.created_by, cols.status), (9102, 9103, 9104))

    def test_ro_description_spelling(self):
        report = {"columns": [{"virtualId": 1, "title": "R/O Description"}]}
        self.assertEqual(columns_of(report).ro_desc, 1)
