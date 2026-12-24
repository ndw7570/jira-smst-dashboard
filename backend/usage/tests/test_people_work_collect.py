import os
from datetime import date, timedelta
from unittest import mock

from django.conf import settings
from django.db import connection
from django.test import SimpleTestCase, override_settings

from config.settings import true_only_env
from usage.models import CollectRun, JiraIssue, SsSheet
from usage.services import fill_jira, full_jira, incremental, runner, upsert_jira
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


START_FIELD = "customfield_10015"
start_field_on = override_settings(JIRA_START_FIELD=START_FIELD)


def with_parent(raw, key="P01-1", summary="합성 상위 작업"):
    raw["fields"]["parent"] = {"id": "1", "key": key, "fields": {"summary": summary}}
    return raw


def with_start(raw, value):
    raw["fields"][START_FIELD] = value
    return raw


class StartAndParentTests(PostgresTestCase):
    def test_search_asks_for_parent_and_no_start_field_when_setting_is_empty(self):
        http = FakeHttp({"issues": []})
        list(JiraApi(http).search_jql("updated >= -2m"))
        fields = http.requests[0][2]["fields"]
        self.assertIn("parent", fields)
        self.assertNotIn(START_FIELD, fields)
        self.assertNotIn("", fields)

    @start_field_on
    def test_search_asks_for_the_configured_start_field(self):
        http = FakeHttp({"issues": []})
        list(JiraApi(http).search_jql("updated >= -2m"))
        self.assertIn(START_FIELD, http.requests[0][2]["fields"])

    def test_save_issue_fills_parent_and_cuts_summary(self):
        save_issue(with_parent(raw_issue(711, NOW), summary="가" * 300))
        issue = JiraIssue.objects.get(id=711)
        self.assertEqual((issue.parent_key, issue.parent_summary), ("P01-1", "가" * 255))
        save_issue(raw_issue(711, NOW))
        issue.refresh_from_db()
        self.assertEqual((issue.parent_key, issue.parent_summary), (None, None))

    def test_parent_without_summary_keeps_key(self):
        raw = raw_issue(712, NOW)
        raw["fields"]["parent"] = {"id": "1", "key": "P01-2"}
        save_issue(raw)
        issue = JiraIssue.objects.get(id=712)
        self.assertEqual((issue.parent_key, issue.parent_summary), ("P01-2", None))

    @start_field_on
    def test_start_date_takes_the_day_from_a_date_or_a_time(self):
        for value, expected in (
            ("2026-12-03", date(2026, 12, 3)),
            ("2026-12-04T09:00:00.000+0900", date(2026, 12, 4)),
            (None, None),
            ("", None),
        ):
            with self.subTest(value=value):
                save_issue(with_start(raw_issue(713, NOW), value))
                self.assertEqual(JiraIssue.objects.get(id=713).start_date, expected)

    @start_field_on
    def test_start_date_of_a_wrong_shape_raises(self):
        for value in ("12/03/2026", "2026-13-40", {"value": "2026-12-03"}, 20261203):
            with self.subTest(value=value), self.assertRaises(ValueError):
                save_issue(with_start(raw_issue(714, NOW), value))
        self.assertFalse(JiraIssue.objects.filter(id=714).exists())

    def test_empty_setting_keeps_start_date_null_even_with_a_value(self):
        save_issue(with_start(raw_issue(715, NOW), "2026-12-03"))
        self.assertIsNone(JiraIssue.objects.get(id=715).start_date)

    def test_incremental_full_and_fill_share_one_save_issue(self):
        for module in (incremental, full_jira, fill_jira):
            with self.subTest(module=module.__name__):
                self.assertIs(module.save_issue, upsert_jira.save_issue)

    @collect_settings
    @people_work_on
    @start_field_on
    def test_assigned_fill_saves_start_and_parent(self):
        remote = FillRemote()
        raw = typed(raw_issue(840, NOW - timedelta(days=50), assignee=person("acc-a")), False)
        remote.assigned = [with_start(with_parent(raw, key="P01-9"), "2026-11-02")]
        self.assertIsNone(run_jira(remote))
        issue = JiraIssue.objects.get(id=840)
        self.assertEqual((issue.start_date, issue.parent_key), (date(2026, 11, 2), "P01-9"))
        self.assertIn(START_FIELD, remote.fill_bodies()[0]["fields"])

    def test_new_columns_exist(self):
        with connection.cursor() as cursor:
            names = {found.name for found in connection.introspection.get_table_description(cursor, "jira_issue")}
        self.assertTrue({"start_date", "parent_key", "parent_summary"} <= names)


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
V0066_SHEET_READS = [
    ("/sheets/11/columns", {"includeAll": "true"}),
    ("/sheets/11", {"columnIds": "2"}),
]


@collect_settings
class SheetReadWithoutAssigneeTests(PostgresTestCase):
    def setUp(self):
        self.sheet = SsSheet.objects.create(id=11, name="S1", workspace=make_workspace(1, "개발"))

    def synthetic_remote(self):
        remote = FakeRemote()
        remote.sheet_columns[11] = PEOPLE_COLUMNS
        remote.sheet_rows[11] = [
            row(1, "진행 중", contacts("a@example.com"), "2026-12-01"),
            row(2, "완료", contacts("a@example.com")),
            row(3, "할 일", contacts("a@example.com", "b@example.com")),
            row(4, "보류", contacts("b@example.com")),
            row(5, "진행 중", contact(name="가나다")),
            row(6, None, contacts("a@example.com")),
        ]
        return remote

    def test_sheet_read_is_the_same_as_v0066_with_switch_on_or_off(self):
        for switch in (False, True):
            with self.subTest(switch=switch), override_settings(PEOPLE_WORK_ENABLED=switch):
                remote = self.synthetic_remote()
                self.assertIsNone(run_smartsheet(remote))
                self.assertEqual(sheet_reads(remote, 11), V0066_SHEET_READS)
                sheet = SsSheet.objects.get(id=11)
                self.assertEqual((sheet.row_total, sheet.done_total), (5, 1))

    @people_work_on
    def test_switch_on_writes_no_assignee_logs(self):
        with self.assertNoLogs("usage.services.full_smartsheet", "WARNING"):
            run_smartsheet(self.synthetic_remote())


class SchemaWithoutSheetPersonTests(PostgresTestCase):
    def test_ss_sheet_person_table_is_gone(self):
        self.assertNotIn("ss_sheet_person", connection.introspection.table_names())

    def test_ss_sheet_has_no_assignee_column_flag(self):
        with connection.cursor() as cursor:
            names = {found.name for found in connection.introspection.get_table_description(cursor, "ss_sheet")}
        self.assertNotIn("has_assignee_col", names)
        self.assertTrue({"row_total", "done_total"} <= names)

