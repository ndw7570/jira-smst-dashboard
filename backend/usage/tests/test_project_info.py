from datetime import UTC, date, datetime, timedelta

from django.test import override_settings

from usage.models import JiraIssue, JiraProject, JiraUser, MetricDay, SsSheet, SsUser
from usage.services import full_jira, full_smartsheet
from usage.services.accounts import USERS_FALLBACK
from usage.services.http import ApiCallError, Http
from usage.services.jira_api import JiraApi
from usage.services.smartsheet_api import SmartsheetApi
from usage.services.upsert_jira import save_issue
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_issue, make_jira_user, make_project, make_ss_user, make_workspace
from usage.tests.fake_remote import JIRA_BASE, NOW, SS_BASE, FakeRemote, collect_settings, reply
from usage.tests.test_full_jira import FullRemote, person, raw_issue

RISK_JQL = (
    "statusCategory != Done AND ((duedate < now() AND priority in (Highest, High)) OR flagged is not EMPTY)"
)
FLAG_FIELD = "customfield_10021"
NO_SUBTASKS = "issuetype not in subTaskIssueTypes()"
TODAY = date(2026, 12, 17)


def run_jira(remote, now=NOW):
    with remote:
        full_jira.run(JiraApi(Http(JIRA_BASE, {})), now)


def run_smartsheet(remote, now=NOW):
    with remote:
        return full_smartsheet.run(SmartsheetApi(Http(SS_BASE, {})), now)


def risk_issue(issue_id, due="2026-12-10", priority="High", flagged=False, project=(10001, "P01")):
    raw = raw_issue(issue_id, NOW - timedelta(days=40), project=project, assignee=person("acc-hong"))
    raw["fields"].update({
        "summary": f"리스크 {issue_id}",
        "duedate": due,
        "priority": {"name": priority, "id": "2"},
        FLAG_FIELD: [{"value": "Impediment"}] if flagged else None,
    })
    return raw


def counts_paths(remote):
    return [body["jql"] for _, url, _, body in remote.requests if url.endswith("/search/approximate-count")]


@collect_settings
class JiraProjectInfoTests(PostgresTestCase):
    def test_lead_and_counts_without_subtasks_from_jira(self):
        remote = FullRemote()
        remote.leads = {"10001": person("acc-kim"), "10002": person("acc-new-lead", active=False)}
        remote.counts.update({
            f"project = 10001 AND {NO_SUBTASKS}": 40, f"project = 10001 AND {NO_SUBTASKS} AND statusCategory = Done": 25,
            "project = 10001": 55, "project = 10001 AND statusCategory = Done": 33,
            f"project = 10002 AND {NO_SUBTASKS}": 0, f"project = 10002 AND {NO_SUBTASKS} AND statusCategory = Done": 0,
        })
        run_jira(remote)
        first = JiraProject.objects.get(id=10001)
        self.assertEqual((first.lead_id, first.issue_total, first.done_total), ("acc-kim", 40, 25))
        second = JiraProject.objects.get(id=10002)
        self.assertEqual((second.lead_id, second.issue_total, second.done_total), ("acc-new-lead", 0, 0))
        new_lead = JiraUser.objects.get(account_id="acc-new-lead")
        self.assertTrue(new_lead.is_deleted)
        asked = [(url.removeprefix(JIRA_BASE), params) for _, url, params, _ in remote.requests if "/project/100" in url]
        self.assertEqual(asked, [
            ("/rest/api/3/project/10001", {"expand": "lead"}),
            ("/rest/api/3/project/10002", {"expand": "lead"}),
        ])
        self.assertIn(f"project = 10001 AND {NO_SUBTASKS} AND statusCategory = Done", counts_paths(remote))
        self.assertNotIn("project = 10001", counts_paths(remote))

    def test_known_lead_is_not_marked_deleted(self):
        make_jira_user("acc-kim", "김", assignable=True)
        remote = FullRemote()
        remote.leads = {"10001": person("acc-kim")}
        run_jira(remote)
        self.assertFalse(JiraUser.objects.get(account_id="acc-kim").is_deleted)

    def test_deleted_space_gets_no_project_calls(self):
        remote = FullRemote()
        remote.spaces[1]["archived"] = True
        run_jira(remote)
        self.assertFalse([url for _, url, _, _ in remote.requests if url.endswith("/project/10002")])
        self.assertIsNone(JiraProject.objects.get(id=10002).done_total)

    def test_created_estimated_from_first_known_ticket(self):
        project = make_project("P01", project_id=10001)
        make_issue(901, project, NOW - timedelta(days=50), created_at=datetime(2026, 3, 14, 1, tzinfo=UTC))
        make_issue(902, project, NOW - timedelta(days=50), created_at=datetime(2026, 5, 1, 1, tzinfo=UTC))
        run_jira(FullRemote())
        first = JiraProject.objects.get(id=10001)
        self.assertEqual((first.created_at, first.created_estimated), (datetime(2026, 3, 14, 1, tzinfo=UTC), True))
        second = JiraProject.objects.get(id=10002)
        self.assertEqual((second.created_at, second.created_estimated), (None, False))

    def test_estimate_moves_earlier_but_confirmed_date_stays(self):
        project = make_project("P01", project_id=10001)
        make_issue(901, project, NOW - timedelta(days=50), created_at=datetime(2026, 5, 1, 1, tzinfo=UTC))
        run_jira(FullRemote())
        make_issue(902, project, NOW - timedelta(days=50), created_at=datetime(2026, 2, 1, 1, tzinfo=UTC))
        run_jira(FullRemote())
        self.assertEqual(JiraProject.objects.get(id=10001).created_at, datetime(2026, 2, 1, 1, tzinfo=UTC))
        JiraProject.objects.filter(id=10001).update(
            created_at=datetime(2026, 4, 1, 1, tzinfo=UTC), created_estimated=False,
        )
        run_jira(FullRemote())
        confirmed = JiraProject.objects.get(id=10001)
        self.assertEqual((confirmed.created_at, confirmed.created_estimated), (datetime(2026, 4, 1, 1, tzinfo=UTC), False))

    def test_project_call_failure_fails_the_run(self):
        remote = FullRemote()
        remote.queue("/rest/api/3/project/10001", reply(500))
        with self.assertRaises(ApiCallError):
            run_jira(remote)


@collect_settings
class JiraRiskTests(PostgresTestCase):
    def test_risk_jql_marks_issues_and_saves_fields(self):
        remote = FullRemote()
        remote.risk_issues = [
            risk_issue(701), risk_issue(702, priority="Highest"), risk_issue(703, due=None, priority="Low", flagged=True),
        ]
        run_jira(remote)
        risk_bodies = [body for body in remote.jql_requests() if body["jql"] == RISK_JQL]
        self.assertEqual(len(risk_bodies), 1)
        self.assertTrue({"summary", "duedate", "priority", FLAG_FIELD} <= set(risk_bodies[0]["fields"]))
        self.assertEqual(set(JiraIssue.objects.filter(is_risk=True).values_list("id", flat=True)), {701, 702, 703})
        first = JiraIssue.objects.get(id=701)
        self.assertEqual(
            (first.issue_key, first.summary, first.due_date, first.priority, first.flagged),
            ("P01-701", "리스크 701", date(2026, 12, 10), "High", False),
        )
        flagged = JiraIssue.objects.get(id=703)
        self.assertEqual((flagged.due_date, flagged.priority, flagged.flagged), (None, "Low", True))

    def test_issue_dropped_from_next_result_is_no_longer_risk(self):
        remote = FullRemote()
        remote.risk_issues = [risk_issue(701), risk_issue(702), risk_issue(703)]
        run_jira(remote)
        remote = FullRemote()
        remote.risk_issues = [risk_issue(701), risk_issue(702)]
        run_jira(remote, NOW + timedelta(days=1))
        self.assertEqual(
            dict(JiraIssue.objects.values_list("id", "is_risk")), {701: True, 702: True, 703: False},
        )

    def test_incremental_save_keeps_risk_flag(self):
        remote = FullRemote()
        remote.risk_issues = [risk_issue(701)]
        run_jira(remote)
        changed = risk_issue(701, due="2026-12-12")
        save_issue(changed)
        issue = JiraIssue.objects.get(id=701)
        self.assertEqual((issue.is_risk, issue.due_date), (True, date(2026, 12, 12)))


@collect_settings
class JiraMetricTests(PostgresTestCase):
    def test_four_numbers_for_today(self):
        remote = FullRemote()
        remote.counts.update({
            "statusCategory != Done": 1200, "duedate < now() AND statusCategory != Done": 803,
        })
        remote.app_roles = [
            {"key": "jira-servicedesk", "numberOfSeats": 5, "remainingSeats": 1},
            {"key": "jira-software", "numberOfSeats": 150, "remainingSeats": 12},
        ]
        run_jira(remote)
        run_jira(remote)
        self.assertEqual(
            dict(MetricDay.objects.filter(day=TODAY, tool="jira").values_list("name", "value")),
            {"open_total": 1200, "overdue_open": 803, "seats_bought": 150, "seats_remaining": 12},
        )
        self.assertEqual(MetricDay.objects.count(), 4)

    def test_missing_software_role_logs_and_keeps_counts(self):
        remote = FullRemote()
        remote.app_roles = [{"key": "jira-servicedesk", "numberOfSeats": 5, "remainingSeats": 1}]
        with self.assertLogs("usage.services.full_jira", "ERROR") as logs:
            run_jira(remote)
        self.assertIn("jira-software", logs.output[0])
        self.assertEqual(
            set(MetricDay.objects.values_list("name", flat=True)), {"open_total", "overdue_open"},
        )


def sheet_item(sheet_id, owner, created="2026-03-14T01:00:00Z"):
    return {"id": sheet_id, "name": f"시트 {sheet_id}", "owner": owner, "ownerId": 900 + sheet_id, "createdAt": created}


@collect_settings
class SmartsheetSheetInfoTests(PostgresTestCase):
    def test_owner_and_created_for_known_sheets_over_pages(self):
        workspace = make_workspace(1, "개발")
        make_ss_user("hong@example.com", "홍")
        SsSheet.objects.create(id=11, name="S1", workspace=workspace)
        SsSheet.objects.create(id=12, name="S2", workspace=workspace)
        remote = FakeRemote()
        remote.sheet_pages = [
            {"pageNumber": 1, "totalPages": 2, "data": [sheet_item(11, "HONG@example.com")]},
            {"pageNumber": 2, "totalPages": 2, "data": [sheet_item(12, "gone@example.com", "2026-05-01T00:00:00Z"),
                                                        sheet_item(99, "hong@example.com")]},
        ]
        run_smartsheet(remote)
        asked = [params for _, url, params, _ in remote.requests if url == f"{SS_BASE}/sheets"]
        self.assertEqual(asked, [
            {"include": "ownerInfo", "page": 1, "pageSize": 50},
            {"include": "ownerInfo", "page": 2, "pageSize": 50},
        ])
        sheets = {row["id"]: row for row in SsSheet.objects.values("id", "owner_id", "created_at")}
        self.assertEqual(sheets[11], {"id": 11, "owner_id": "hong@example.com",
                                      "created_at": datetime(2026, 3, 14, 1, tzinfo=UTC)})
        self.assertEqual(sheets[12]["owner_id"], "gone@example.com")
        self.assertNotIn(99, sheets)
        self.assertTrue(SsUser.objects.get(email="gone@example.com").is_deleted)
        self.assertFalse(SsUser.objects.get(email="hong@example.com").is_deleted)

    def test_sheet_list_failure_fails_the_run(self):
        remote = FakeRemote()
        remote.queue(f"{SS_BASE}/sheets", reply(500))
        with self.assertRaises(ApiCallError):
            run_smartsheet(remote)


def status_cell(column_id, value):
    return {"columnId": column_id, "value": value, "displayValue": value}


def sheet_rows(column_id, *values):
    return [{"id": 5000 + n, "cells": [] if value is None else [status_cell(column_id, value)]}
            for n, value in enumerate(values)]


def sheet_reads(remote, sheet_id):
    return [(url.removeprefix(SS_BASE), params) for _, url, params, _ in remote.requests
            if url.startswith(f"{SS_BASE}/sheets/{sheet_id}")]


@collect_settings
class SmartsheetProgressTests(PostgresTestCase):
    def setUp(self):
        self.workspace = make_workspace(1, "개발")
        SsSheet.objects.create(id=11, name="S1", workspace=self.workspace)

    def test_status_column_counts_rows_with_value_and_done_rows(self):
        remote = FakeRemote()
        remote.sheet_columns[11] = [{"id": 1, "title": "작업", "primary": True}, {"id": 2, "title": " STATUS "}]
        remote.sheet_rows[11] = sheet_rows(2, "완료", "Complete", "진행 중", "", None, "  ", "보류", "알 수 없음")
        run_smartsheet(remote)
        sheet = SsSheet.objects.get(id=11)
        self.assertEqual((sheet.row_total, sheet.done_total), (5, 2))
        self.assertEqual(sheet_reads(remote, 11), [
            ("/sheets/11/columns", {"includeAll": "true"}),
            ("/sheets/11", {"columnIds": "2"}),
        ])

    def test_sheet_without_status_column_gets_nulls_with_one_call(self):
        SsSheet.objects.filter(id=11).update(row_total=4, done_total=1)
        remote = FakeRemote()
        remote.sheet_columns[11] = [{"id": 1, "title": "Status 메모"}, {"id": 3, "title": "상태"}]
        run_smartsheet(remote)
        sheet = SsSheet.objects.get(id=11)
        self.assertEqual((sheet.row_total, sheet.done_total), (None, None))
        self.assertEqual(sheet_reads(remote, 11), [("/sheets/11/columns", {"includeAll": "true"})])

    def test_status_column_without_values_gets_nulls(self):
        remote = FakeRemote()
        remote.sheet_columns[11] = [{"id": 2, "title": "Status"}]
        remote.sheet_rows[11] = sheet_rows(2, None, "", " ")
        run_smartsheet(remote)
        sheet = SsSheet.objects.get(id=11)
        self.assertEqual((sheet.row_total, sheet.done_total), (None, None))

    def test_one_failing_sheet_is_skipped_and_reported(self):
        SsSheet.objects.create(id=12, name="S2", workspace=self.workspace, row_total=9, done_total=3)
        remote = FakeRemote()
        remote.sheet_columns[11] = [{"id": 2, "title": "Status"}]
        remote.sheet_rows[11] = sheet_rows(2, "완료", "대기")
        remote.queue(f"{SS_BASE}/sheets/12/columns", reply(404))
        with self.assertLogs("usage.services.full_smartsheet", "ERROR") as logs:
            notice = run_smartsheet(remote)
        self.assertIn("HTTP 404 GET /sheets/{id}/columns", logs.output[0])
        self.assertEqual(notice, "시트 완료율 받기 실패 1개: HTTP 404 GET /sheets/{id}/columns")
        totals = dict(SsSheet.objects.filter(id__in=[11, 12]).values_list("id", "row_total"))
        self.assertEqual(totals, {11: 2, 12: 9})
        self.assertEqual(SsSheet.objects.get(id=12).done_total, 3)

    def test_deleted_sheet_is_not_read(self):
        SsSheet.objects.create(id=13, name="S3", workspace=self.workspace, is_deleted=True)
        remote = FakeRemote()
        run_smartsheet(remote)
        self.assertEqual(sheet_reads(remote, 13), [])
        self.assertEqual(sheet_reads(remote, 11), [("/sheets/11/columns", {"includeAll": "true"})])

    def test_sheet_failure_keeps_users_fallback_notice_exact(self):
        remote = FakeRemote()
        remote.queue(f"{SS_BASE}/users", reply(403))
        remote.queue(f"{SS_BASE}/sheets/11/columns", reply(500))
        with self.assertLogs("usage.services.full_smartsheet", "ERROR"):
            notice = run_smartsheet(remote)
        self.assertEqual(notice, USERS_FALLBACK)


@override_settings(JIRA_FLAGGED_FIELD="customfield_19999")
@collect_settings
class FlagFieldSettingTests(PostgresTestCase):
    def test_flag_field_follows_setting(self):
        remote = FullRemote()
        raw = risk_issue(701)
        raw["fields"]["customfield_19999"] = [{"value": "Impediment"}]
        remote.risk_issues = [raw]
        run_jira(remote)
        self.assertIn("customfield_19999", remote.jql_requests()[0]["fields"])
        self.assertTrue(JiraIssue.objects.get(id=701).flagged)
