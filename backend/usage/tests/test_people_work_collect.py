import os
from datetime import date, timedelta
from unittest import mock

from django.conf import settings
from django.test import SimpleTestCase, override_settings

from config.settings import true_only_env
from usage.models import CollectRun, JiraIssue, SsSheet, SsSheetPerson
from usage.services import full_jira, runner
from usage.services.http import Http
from usage.services.jira_api import JiraApi
from usage.services.upsert_jira import save_issue
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_issue, make_jira_user, make_project, make_workspace
from usage.tests.fake_remote import JIRA_BASE, NOW, SS_BASE, FakeRemote, collect_settings, reply
from usage.tests.test_clients import FakeHttp
from usage.tests.test_full_jira import FullRemote, person, raw_issue
from usage.tests.test_project_info import run_smartsheet, sheet_reads

WINDOW = "(statusCategory != Done OR statusCategoryChangedDate >= -365d)"
ASSIGNED_JQL = f"assignee is not EMPTY AND issuetype not in subTaskIssueTypes() AND {WINDOW}"
SUBTASK_JQL = f"assignee is not EMPTY AND issuetype in subTaskIssueTypes() AND {WINDOW}"
ENV_NAME = "P021_TEST_PEOPLE_WORK"
people_work_on = override_settings(PEOPLE_WORK_ENABLED=True)
FILL_PREFIX = "assignee is not EMPTY"


def read_switch(value):
    with mock.patch.dict(os.environ):
        os.environ.pop(ENV_NAME, None)
        if value is not None:
            os.environ[ENV_NAME] = value
        return true_only_env(ENV_NAME)


class SwitchSettingTests(SimpleTestCase):
    def test_only_true_turns_on(self):
        for value in (None, "", "false", "False", "1", "yes", "on", "t", "truee"):
            with self.subTest(value=value):
                self.assertIs(read_switch(value), False)
        for value in ("true", " true ", "TRUE", "True"):
            with self.subTest(value=value):
                self.assertIs(read_switch(value), True)

    def test_defaults_are_off(self):
        self.assertIs(settings.PEOPLE_WORK_ENABLED, False)
        self.assertIs(settings.PEOPLE_WORK_TV_ENABLED, False)


def typed(raw, subtask):
    raw["fields"]["issuetype"] = {"id": "10003" if subtask else "10001", "name": "하위 작업" if subtask else "작업",
                                  "subtask": subtask}
    return raw


class FillRemote(FullRemote):
    def __init__(self):
        super().__init__()
        self.assigned = []
        self.subtask_ids = []
        self.fail_fill = False

    def handle(self, method, url, headers=None, params=None, json=None, timeout=None):
        if url.endswith("/search/jql") and json["jql"].startswith(FILL_PREFIX):
            self.requests.append((method, url, params, dict(json)))
            if self.fail_fill:
                return reply(500)
            if "issuetype in subTaskIssueTypes()" in json["jql"]:
                return reply(200, {"issues": [{"id": str(issue_id)} for issue_id in self.subtask_ids]})
            return reply(200, {"issues": [dict(issue) for issue in self.assigned]})
        return super().handle(method, url, headers, params, json, timeout)

    def fill_bodies(self):
        return [body for body in self.jql_requests() if body["jql"].startswith(FILL_PREFIX)]


def run_jira(remote, now=NOW):
    with remote:
        return full_jira.run(JiraApi(Http(JIRA_BASE, {})), now)


class IssueTypeTests(PostgresTestCase):
    def test_search_asks_for_issuetype(self):
        http = FakeHttp({"issues": []})
        list(JiraApi(http).search_jql("updated >= -2m"))
        self.assertIn("issuetype", http.requests[0][2]["fields"])

    def test_save_issue_fills_is_subtask_both_ways(self):
        save_issue(typed(raw_issue(701, NOW), subtask=True))
        self.assertTrue(JiraIssue.objects.get(id=701).is_subtask)
        save_issue(typed(raw_issue(701, NOW), subtask=False))
        self.assertFalse(JiraIssue.objects.get(id=701).is_subtask)

    def test_search_ids_follows_pages_and_asks_only_id(self):
        http = FakeHttp({"issues": [{"id": "1"}], "nextPageToken": "N"}, {"issues": [{"id": "2"}]})
        self.assertEqual([raw["id"] for raw in JiraApi(http).search_ids("x")], ["1", "2"])
        first, second = http.requests
        self.assertEqual((first[2]["jql"], first[2]["fields"]), ("x", ["id"]))
        self.assertEqual(second[2]["nextPageToken"], "N")


@collect_settings
class AssignedFillTests(PostgresTestCase):
    def test_switch_off_sends_no_fill_jql(self):
        remote = FillRemote()
        self.assertIsNone(run_jira(remote))
        self.assertEqual(remote.fill_bodies(), [])

    @people_work_on
    def test_fill_upserts_assigned_tickets_and_marks_old_subtasks(self):
        project = make_project("P01", project_id=10001)
        old = make_issue(801, project, NOW - timedelta(days=90))
        kept = make_issue(802, project, NOW - timedelta(days=90))
        remote = FillRemote()
        remote.assigned = [typed(raw_issue(810, NOW - timedelta(days=50), assignee=person("acc-a")), False)]
        remote.subtask_ids = [801, 999]
        with self.assertLogs("usage.services.full_jira", "INFO") as logs:
            self.assertIsNone(run_jira(remote))
        self.assertEqual(JiraIssue.objects.get(id=810).assignee_id, "acc-a")
        self.assertFalse(JiraIssue.objects.get(id=810).is_subtask)
        self.assertTrue(JiraIssue.objects.get(id=old.id).is_subtask)
        self.assertFalse(JiraIssue.objects.get(id=kept.id).is_subtask)
        self.assertFalse(JiraIssue.objects.filter(id=999).exists())
        bodies = remote.fill_bodies()
        self.assertEqual([body["jql"] for body in bodies], [ASSIGNED_JQL, SUBTASK_JQL])
        self.assertIn("issuetype", bodies[0]["fields"])
        self.assertEqual(bodies[1]["fields"], ["id"])
        line = next(line for line in logs.output if "담당 티켓 채우기" in line)
        self.assertRegex(line, r"담당 티켓 1건, 하위 작업 2건, 완료 시각 없는 완료 0건, \d+\.\d초")

    @people_work_on
    @override_settings(DASHBOARD_MAX_DAYS=90)
    def test_window_follows_dashboard_max_days(self):
        remote = FillRemote()
        run_jira(remote)
        self.assertEqual([body["jql"] for body in remote.fill_bodies()], [
            ASSIGNED_JQL.replace("-365d", "-90d"),
            SUBTASK_JQL.replace("-365d", "-90d"),
        ])

    @people_work_on
    def test_done_without_change_time_is_counted_in_log(self):
        project = make_project("P01", project_id=10001)
        user = make_jira_user("acc-a", "가나다", "a@example.com")
        make_issue(820, project, NOW - timedelta(days=90), assignee=user, status_category="done")
        make_issue(821, project, NOW - timedelta(days=90), assignee=user, status_category="done", status_changed_at=NOW)
        remote = FillRemote()
        with self.assertLogs("usage.services.full_jira", "INFO") as logs:
            run_jira(remote)
        self.assertTrue(any("완료 시각 없는 완료 1건" in line for line in logs.output))

    @people_work_on
    def test_fill_failure_fails_only_that_step_and_names_it(self):
        project = make_project("P01", project_id=10001)
        make_issue(801, project, NOW - timedelta(days=90))
        remote = FillRemote()
        remote.fail_fill = True
        remote.issues_30d = [typed(raw_issue(830, NOW - timedelta(days=1)), False)]
        with self.assertLogs("usage.services.full_jira", "ERROR") as logs:
            notice = run_jira(remote)
        self.assertEqual(notice, "담당 티켓 채우기 실패: HTTP 500 POST /rest/api/3/search/jql")
        self.assertIn("담당 티켓 채우기", logs.output[0])
        self.assertTrue(JiraIssue.objects.filter(id=830).exists())
        self.assertFalse(JiraIssue.objects.get(id=801).is_subtask)

    @people_work_on
    def test_fill_failure_is_kept_in_run_error_with_status_ok(self):
        remote = FillRemote()
        remote.fail_fill = True
        with remote, mock.patch.object(runner, "run_fill", lambda now, config: None), \
                self.assertLogs("usage.services.full_jira", "ERROR"):
            runs = runner.run_once(NOW)
        jira = next(run for run in runs if run.tool == CollectRun.Tool.JIRA)
        self.assertEqual((jira.kind, jira.status), (CollectRun.Kind.FULL, CollectRun.Status.OK))
        self.assertIn("담당 티켓 채우기 실패", jira.error)


def column(column_id, title, kind="TEXT_NUMBER", **extra):
    return {"id": column_id, "title": title, "type": kind, **extra}


def contact(email=None, name=None):
    value = {"objectType": "CONTACT"}
    if email:
        value["email"] = email
    if name:
        value["name"] = name
    return value


def contacts(*emails):
    return {"objectType": "MULTI_CONTACT", "values": [contact(email) for email in emails]}


def row(row_id, status=None, assignee=None, due=None):
    cells = []
    if status is not None:
        cells.append({"columnId": 2, "value": status, "displayValue": status})
    if assignee is not None:
        cells.append({"columnId": 3, "objectValue": assignee, "value": "표시"})
    if due is not None:
        cells.append({"columnId": 4, "value": due})
    return {"id": row_id, "cells": cells}


PEOPLE_COLUMNS = [
    column(1, "작업", primary=True), column(2, "Status"), column(3, " Assigned  To ", "MULTI_CONTACT_LIST"),
    column(4, "Due Date", "DATE"),
]


def people_rows(sheet):
    return {
        found.email: (found.row_total, found.done_total, found.doing_total, found.overdue_total, found.counted_on)
        for found in SsSheetPerson.objects.filter(sheet=sheet)
    }


@collect_settings
class SheetPersonTests(PostgresTestCase):
    def setUp(self):
        self.workspace = make_workspace(1, "개발")
        self.sheet = SsSheet.objects.create(id=11, name="S1", workspace=self.workspace)

    def synthetic_remote(self):
        remote = FakeRemote()
        remote.sheet_columns[11] = PEOPLE_COLUMNS
        remote.sheet_rows[11] = [
            row(1, "진행 중", contacts("A@example.com")),
            row(2, "완료", contacts("a@example.com")),
            row(3, "할 일", contacts("a@example.com", "b@example.com")),
            row(4, "보류", contacts("b@example.com")),
            row(5, "진행 중"),
            row(6, None, contacts("a@example.com")),
            row(7, " ", contacts("b@example.com")),
        ]
        return remote

    @people_work_on
    def test_synthetic_sheet_counts_per_person(self):
        remote = self.synthetic_remote()
        run_smartsheet(remote)
        counted = people_rows(self.sheet)
        today = date(2026, 12, 17)
        self.assertEqual(counted, {
            "a@example.com": (3, 1, 1, 0, today),
            "b@example.com": (2, 0, 1, 0, today),
        })
        sheet = SsSheet.objects.get(id=11)
        self.assertEqual((sheet.row_total, sheet.done_total, sheet.has_assignee_col), (5, 1, True))
        self.assertEqual(sheet_reads(remote, 11), [
            ("/sheets/11/columns", {"includeAll": "true", "level": "1"}),
            ("/sheets/11", {"columnIds": "2,3,4", "include": "objectValue", "level": "1"}),
        ])

    @people_work_on
    def test_overdue_counts_unfinished_rows_before_today_and_blank_due_is_not_overdue(self):
        remote = FakeRemote()
        remote.sheet_columns[11] = PEOPLE_COLUMNS
        remote.sheet_rows[11] = [
            row(1, "진행 중", contact("a@example.com"), "2026-12-16"),
            row(2, "완료", contact("a@example.com"), "2026-12-01"),
            row(3, "할 일", contact("a@example.com"), "2026-12-17"),
            row(4, "할 일", contact("a@example.com")),
            row(5, "보류", contact("a@example.com"), "2026-12-10T08:00:00"),
        ]
        run_smartsheet(remote)
        self.assertEqual(people_rows(self.sheet)["a@example.com"][3], 2)

    @people_work_on
    def test_no_due_column_gives_null_overdue(self):
        remote = FakeRemote()
        remote.sheet_columns[11] = [column(2, "Status"), column(3, "담당자", "CONTACT_LIST"), column(4, "Due", "TEXT_NUMBER")]
        remote.sheet_rows[11] = [row(1, "진행 중", contact("a@example.com"), "2026-01-01")]
        run_smartsheet(remote)
        self.assertEqual(people_rows(self.sheet)["a@example.com"][:4], (1, 0, 1, None))
        self.assertEqual(sheet_reads(remote, 11)[1][1]["columnIds"], "2,3")

    @people_work_on
    def test_first_matching_columns_and_titles(self):
        remote = FakeRemote()
        remote.sheet_columns[11] = [
            column(2, "Status"), column(7, "담당", "TEXT_NUMBER"), column(3, "담당", "CONTACT_LIST"),
            column(8, "assignee", "CONTACT_LIST"), column(4, "마감일", "DATE"), column(9, "기한", "DATE"),
        ]
        remote.sheet_rows[11] = []
        run_smartsheet(remote)
        self.assertEqual(sheet_reads(remote, 11)[1][1]["columnIds"], "2,3,4")

    @people_work_on
    def test_sheet_without_assignee_column_gets_no_rows_and_false(self):
        SsSheetPerson.objects.create(sheet=self.sheet, email="a@example.com", row_total=1, done_total=0,
                                     doing_total=0, counted_on=date(2026, 12, 16))
        remote = FakeRemote()
        remote.sheet_columns[11] = [column(2, "Status"), column(3, "Owner", "CONTACT_LIST")]
        remote.sheet_rows[11] = [row(1, "완료")]
        run_smartsheet(remote)
        self.assertEqual(people_rows(self.sheet), {})
        sheet = SsSheet.objects.get(id=11)
        self.assertEqual((sheet.has_assignee_col, sheet.row_total), (False, 1))
        self.assertEqual(sheet_reads(remote, 11)[1][1], {"columnIds": "2"})

    @people_work_on
    def test_assignee_column_without_status_column_gets_no_rows_and_true(self):
        remote = FakeRemote()
        remote.sheet_columns[11] = [column(3, "Assigned", "CONTACT_LIST")]
        run_smartsheet(remote)
        self.assertEqual(people_rows(self.sheet), {})
        self.assertIs(SsSheet.objects.get(id=11).has_assignee_col, True)
        self.assertEqual(len(sheet_reads(remote, 11)), 1)

    @people_work_on
    def test_contact_without_email_is_not_counted_and_logged(self):
        remote = FakeRemote()
        remote.sheet_columns[11] = PEOPLE_COLUMNS
        remote.sheet_rows[11] = [
            row(1, "진행 중", contacts("a@example.com")),
            row(2, "진행 중", {"objectType": "MULTI_CONTACT", "values": [contact(name="가나다")]}),
            row(3, "진행 중", "가나다"),
        ]
        with self.assertLogs("usage.services.full_smartsheet", "WARNING") as logs:
            run_smartsheet(remote)
        self.assertEqual(set(people_rows(self.sheet)), {"a@example.com"})
        self.assertTrue(any("이메일 없는 연락처 2건" in line for line in logs.output))

    @people_work_on
    def test_rows_are_replaced_on_each_read(self):
        SsSheetPerson.objects.create(sheet=self.sheet, email="gone@example.com", row_total=4, done_total=0,
                                     doing_total=0, counted_on=date(2026, 12, 16))
        run_smartsheet(self.synthetic_remote())
        run_smartsheet(self.synthetic_remote())
        self.assertEqual(set(people_rows(self.sheet)), {"a@example.com", "b@example.com"})

    @people_work_on
    def test_failing_sheet_keeps_its_rows(self):
        SsSheetPerson.objects.create(sheet=self.sheet, email="a@example.com", row_total=4, done_total=0,
                                     doing_total=0, counted_on=date(2026, 12, 16))
        remote = FakeRemote()
        remote.queue(f"{SS_BASE}/sheets/11/columns", reply(500))
        with self.assertLogs("usage.services.full_smartsheet", "ERROR"):
            notice = run_smartsheet(remote)
        self.assertIn("시트 완료율 받기 실패 1개", notice)
        self.assertEqual(people_rows(self.sheet)["a@example.com"][0], 4)

    def test_switch_off_reads_only_status_and_empties_people(self):
        SsSheetPerson.objects.create(sheet=self.sheet, email="a@example.com", row_total=4, done_total=0,
                                     doing_total=0, counted_on=date(2026, 12, 16))
        remote = self.synthetic_remote()
        run_smartsheet(remote)
        self.assertFalse(SsSheetPerson.objects.exists())
        self.assertEqual(sheet_reads(remote, 11), [
            ("/sheets/11/columns", {"includeAll": "true"}),
            ("/sheets/11", {"columnIds": "2"}),
        ])
        sheet = SsSheet.objects.get(id=11)
        self.assertEqual((sheet.row_total, sheet.done_total, sheet.has_assignee_col), (5, 1, None))
