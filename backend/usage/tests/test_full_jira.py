import copy
import re
from datetime import date, timedelta
from unittest import mock

from django.test import override_settings

from usage.models import AccountDay, Activity, JiraIssue, JiraProject, JiraUser
from usage.services import full_jira, runner
from usage.services.http import ApiCallError, Http
from usage.services.jira_api import JiraApi
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_issue, make_jira_user, make_project, make_run
from usage.tests.fake_remote import JIRA_BASE, NOW, FakeRemote, collect_settings, reply

THIRTY_DAYS_JQL = "updated >= -30d ORDER BY key ASC"
UPDATED_BY = re.compile(r'^issue in updatedBy\("([^"]+)", "(\d{4}/\d{2}/\d{2})", "\2"\)$')
INCREMENTAL_JQL = re.compile(r"^updated >= -\d+m ORDER BY updated ASC$")
TODAY = date(2026, 12, 17)


def iso(moment):
    return moment.isoformat(timespec="milliseconds")


def person(account_id, active=True, account_type="atlassian"):
    return {
        "accountId": account_id,
        "emailAddress": f"{account_id}@example.com",
        "displayName": account_id,
        "active": active,
        "accountType": account_type,
    }


def space(project_id, key, archived=False, deleted=False):
    return {
        "id": str(project_id),
        "key": key,
        "name": f"샘플 {key}",
        "insight": {"totalIssueCount": 40, "lastIssueUpdateTime": "2026-12-16T11:05:00.000+0900"},
        "archived": archived,
        "deleted": deleted,
    }


def raw_issue(issue_id, updated, project=(10001, "P01"), assignee=None, reporter=None):
    return {
        "id": str(issue_id),
        "key": f"{project[1]}-{issue_id}",
        "fields": {
            "assignee": assignee,
            "reporter": reporter,
            "project": {"id": str(project[0]), "key": project[1], "name": f"샘플 {project[1]}"},
            "updated": iso(updated),
            "created": iso(updated - timedelta(days=1)),
            "status": {"statusCategory": {"key": "indeterminate"}},
            "statuscategorychangedate": None,
        },
    }


class FullRemote(FakeRemote):
    def __init__(self):
        super().__init__()
        self.spaces = [space(10001, "P01"), space(10002, "P02")]
        self.assignable_people = {"P01": [person("acc-hong"), person("acc-kim")], "P02": [person("acc-lee")]}
        self.issues_30d = []
        self.updated_by = {}
        self.failing = set()

    def handle(self, method, url, headers=None, params=None, json=None, timeout=None):
        self.requests.append((method, url, copy.deepcopy(params), copy.deepcopy(json)))
        for url_part, replies in self.queued.items():
            if url_part in url and replies:
                return replies.pop(0)
        path = url.removeprefix(JIRA_BASE)
        if path == "/rest/api/3/project/search":
            return reply(200, {"isLast": True, "values": copy.deepcopy(self.spaces)})
        if path == "/rest/api/3/user/assignable/search":
            return reply(200, copy.deepcopy(self.assignable_people.get(params["project"], [])))
        if path == "/rest/api/3/search/approximate-count":
            return reply(200, {"count": len(self.issues_30d)})
        if path == "/rest/api/3/search/jql":
            match = UPDATED_BY.match(json["jql"])
            if match and match.groups() in self.failing:
                return reply(500)
            return reply(200, {"issues": copy.deepcopy(self.search(json["jql"])), "isLast": True})
        raise AssertionError(f"예상 밖 요청 {method} {url}")

    def search(self, jql):
        if jql == THIRTY_DAYS_JQL:
            return self.issues_30d
        if INCREMENTAL_JQL.match(jql):
            return []
        match = UPDATED_BY.match(jql)
        if match is None:
            raise AssertionError(f"예상 밖 JQL {jql}")
        return self.updated_by.get(match.groups(), [])

    def updated_by_calls(self):
        calls = []
        for body in self.jql_requests():
            match = UPDATED_BY.match(body["jql"])
            if match:
                calls.append(match.groups())
        return calls


def run_full(remote, now=NOW):
    with remote:
        full_jira.run(JiraApi(Http(JIRA_BASE, {})), now)


def assignable_values():
    return dict(JiraUser.objects.values_list("account_id", "assignable"))


@collect_settings
class SpaceTests(PostgresTestCase):
    def test_spaces_upserted_and_missing_or_archived_marked_deleted(self):
        make_project("OLD", project_id=10009)
        make_project("P01", name="예전 이름", project_id=10001)
        remote = FullRemote()
        remote.spaces.append(space(10003, "P03", archived=True))
        remote.spaces.append(space(10004, "P04", deleted=True))
        run_full(remote)
        projects = {row["id"]: row for row in JiraProject.objects.values()}
        self.assertEqual(projects[10001]["name"], "샘플 P01")
        self.assertEqual(projects[10001]["issue_total"], 40)
        self.assertEqual(projects[10001]["last_issue_update_at"], NOW.replace(hour=2, minute=5) - timedelta(days=1))
        self.assertFalse(projects[10002]["is_deleted"])
        self.assertTrue(projects[10003]["is_deleted"])
        self.assertTrue(projects[10004]["is_deleted"])
        self.assertTrue(projects[10009]["is_deleted"])
        asked = [params["project"] for _, url, params, _ in remote.requests if url.endswith("/assignable/search")]
        self.assertEqual(asked, ["P01", "P02"])

    def test_key_moved_and_reused_same_day(self):
        make_project("P01", project_id=10001)
        make_project("P02", project_id=10002)
        remote = FullRemote()
        remote.spaces = [space(10005, "P01"), space(10001, "P09"), space(10002, "P02")]
        run_full(remote)
        run_full(remote)
        alive = dict(JiraProject.objects.filter(is_deleted=False).values_list("id", "key"))
        self.assertEqual(alive, {10005: "P01", 10001: "P09", 10002: "P02"})


@collect_settings
class AssignableTests(PostgresTestCase):
    def test_person_missing_from_union_becomes_not_assignable(self):
        make_jira_user("acc-old", "예전", assignable=True)
        make_jira_user("acc-lee", "이", assignable=False)
        run_full(FullRemote())
        self.assertEqual(
            assignable_values(),
            {"acc-old": False, "acc-lee": True, "acc-hong": True, "acc-kim": True},
        )

    def test_one_space_500_keeps_assignable_and_fails_run(self):
        make_jira_user("acc-old", "예전", assignable=True)
        make_jira_user("acc-lee", "이", assignable=False)
        before = assignable_values()
        remote = FullRemote()
        remote.queue("/user/assignable/search", reply(200, [person("acc-hong")]), reply(500))
        with remote:
            runs = runner.run_once(NOW)
        jira = next(run for run in runs if run.tool == "jira")
        self.assertEqual((jira.kind, jira.status), ("full", "failed"))
        self.assertEqual(jira.error, "HTTP 500 GET /rest/api/3/user/assignable/search")
        self.assertEqual(assignable_values(), before)

    def test_assignable_failure_raises(self):
        remote = FullRemote()
        remote.queue("/user/assignable/search", reply(500))
        with self.assertRaises(ApiCallError):
            run_full(remote)


@collect_settings
class ThirtyDayTests(PostgresTestCase):
    def test_count_then_thirty_day_search(self):
        remote = FullRemote()
        remote.issues_30d = [raw_issue(901, NOW - timedelta(days=2), assignee=person("acc-hong"))]
        run_full(remote)
        urls = [url.removeprefix(JIRA_BASE) for _, url, _, _ in remote.requests]
        count_at = urls.index("/rest/api/3/search/approximate-count")
        self.assertLess(count_at, urls.index("/rest/api/3/search/jql"))
        self.assertEqual(remote.requests[count_at][3], {"jql": THIRTY_DAYS_JQL})
        self.assertEqual(remote.jql_requests()[0]["jql"], THIRTY_DAYS_JQL)
        self.assertEqual(len(remote.jql_requests()[0]["fields"]), 7)
        self.assertEqual(JiraIssue.objects.get(id=901).assignee_id, "acc-hong")

    def test_issue_missing_from_thirty_days_is_deleted_and_restored(self):
        project = make_project("P01", project_id=10001)
        make_issue(901, project, NOW - timedelta(days=3))
        make_issue(902, project, NOW - timedelta(days=40))
        run_full(FullRemote())
        self.assertTrue(JiraIssue.objects.get(id=901).is_deleted)
        self.assertFalse(JiraIssue.objects.get(id=902).is_deleted)
        remote = FullRemote()
        remote.issues_30d = [raw_issue(901, NOW - timedelta(days=3))]
        run_full(remote)
        self.assertFalse(JiraIssue.objects.get(id=901).is_deleted)


@collect_settings
class PeopleTests(PostgresTestCase):
    def test_inactive_person_outside_union_and_thirty_days_is_deleted(self):
        make_jira_user("acc-gone", "퇴사", active=False, assignable=True)
        make_jira_user("acc-active", "재직", active=True, assignable=False)
        remote = FullRemote()
        remote.issues_30d = [raw_issue(901, NOW - timedelta(days=5), assignee=person("acc-quit", active=False))]
        run_full(remote)
        deleted = dict(JiraUser.objects.values_list("account_id", "is_deleted"))
        self.assertTrue(deleted["acc-gone"])
        self.assertFalse(deleted["acc-active"])
        self.assertFalse(deleted["acc-quit"])
        self.assertFalse(deleted["acc-hong"])

    def test_deleted_person_back_in_union_is_revived(self):
        JiraUser.objects.filter(pk=make_jira_user("acc-lee", "이", active=False).pk).update(is_deleted=True)
        run_full(FullRemote())
        person = JiraUser.objects.get(account_id="acc-lee")
        self.assertEqual((person.is_deleted, person.active, person.assignable), (False, True, True))


def two_people_remote():
    remote = FullRemote()
    remote.assignable_people = {"P01": [person("acc-hong"), person("acc-kim")], "P02": []}
    return remote


def activity_rows():
    return set(Activity.objects.values_list("user_key", "item_id", "unit_id", "day"))


def run_cycle(remote, now=NOW):
    with remote, mock.patch.object(runner.full_smartsheet, "run", return_value=None):
        runs = runner.run_once(now)
    return next(run for run in runs if run.tool == "jira")


@collect_settings
class UpdatedByTests(PostgresTestCase):
    def test_updated_by_jql(self):
        self.assertEqual(
            full_jira.updated_by_jql("acc-hong", date(2026, 12, 5)),
            'issue in updatedBy("acc-hong", "2026/12/05", "2026/12/05")',
        )

    @override_settings(ACTIVITY_BACKFILL_DAYS=3)
    def test_first_run_backfill_calls(self):
        remote = two_people_remote()
        remote.updated_by = {
            ("acc-hong", "2026/12/14"): [raw_issue(901, NOW - timedelta(days=3))],
            ("acc-kim", "2026/12/16"): [raw_issue(902, NOW - timedelta(days=1), project=(10002, "P02"))],
        }
        with self.assertLogs("usage.services.full_jira", "INFO") as logs:
            run_full(remote)
        self.assertEqual(remote.updated_by_calls(), [
            ("acc-hong", "2026/12/14"), ("acc-kim", "2026/12/14"),
            ("acc-hong", "2026/12/15"), ("acc-kim", "2026/12/15"),
            ("acc-hong", "2026/12/16"), ("acc-kim", "2026/12/16"),
        ])
        self.assertTrue(all(len(body["fields"]) == 7 for body in remote.jql_requests()))
        self.assertEqual(activity_rows(), {
            ("acc-hong", 901, 10001, date(2026, 12, 14)),
            ("acc-kim", 902, 10002, date(2026, 12, 16)),
        })
        self.assertIn("INFO:usage.services.full_jira:updatedBy 2026-12-14: 2명 1건", logs.output)
        self.assertIn("INFO:usage.services.full_jira:updatedBy 2026-12-15: 2명 0건", logs.output)

    def test_target_people_atlassian_active_alive(self):
        make_jira_user("acc-app", "앱", account_type="app", assignable=False)
        make_jira_user("acc-off", "비활성", active=False, assignable=False)
        make_jira_user("acc-free", "배정 불가", assignable=False)
        make_run("jira", "full", "ok", NOW - timedelta(days=1))
        remote = two_people_remote()
        run_full(remote)
        self.assertEqual(
            [account for account, _ in remote.updated_by_calls()], ["acc-free", "acc-hong", "acc-kim"],
        )

    def test_after_yesterday_ok_only_yesterday(self):
        make_run("jira", "full", "ok", NOW - timedelta(days=1))
        remote = two_people_remote()
        run_full(remote)
        self.assertEqual(remote.updated_by_calls(), [("acc-hong", "2026/12/16"), ("acc-kim", "2026/12/16")])

    def test_after_gap_four_days(self):
        make_run("jira", "full", "ok", NOW - timedelta(days=4))
        remote = two_people_remote()
        run_full(remote)
        days = sorted({day for _, day in remote.updated_by_calls()})
        self.assertEqual(days, ["2026/12/13", "2026/12/14", "2026/12/15", "2026/12/16"])
        self.assertEqual(len(remote.updated_by_calls()), 8)

    def test_fill_dates_capped(self):
        make_run("jira", "full", "ok", NOW - timedelta(days=100))
        dates = full_jira.fill_dates(TODAY)
        self.assertEqual(len(dates), 30)
        self.assertEqual((dates[0], dates[-1]), (TODAY - timedelta(days=30), TODAY - timedelta(days=1)))

    def test_fill_dates_ignores_failed_incremental_and_other_tool(self):
        make_run("jira", "full", "ok", NOW - timedelta(days=5))
        make_run("jira", "full", "failed", NOW - timedelta(days=1))
        make_run("jira", "incremental", "ok", NOW - timedelta(days=1))
        make_run("smartsheet", "full", "ok", NOW - timedelta(days=1))
        self.assertEqual(full_jira.fill_dates(TODAY)[0], TODAY - timedelta(days=5))

    def test_fill_dates_empty_after_today_ok(self):
        make_run("jira", "full", "ok", NOW - timedelta(hours=1))
        self.assertEqual(full_jira.fill_dates(TODAY), [])

    def test_unknown_issue_upserted(self):
        make_run("jira", "full", "ok", NOW - timedelta(days=1))
        remote = two_people_remote()
        remote.updated_by = {
            ("acc-hong", "2026/12/16"): [raw_issue(950, NOW - timedelta(days=1), project=(10003, "P03"))],
        }
        run_full(remote)
        self.assertEqual(JiraIssue.objects.get(id=950).project_id, 10003)
        self.assertEqual(activity_rows(), {("acc-hong", 950, 10003, date(2026, 12, 16))})

    @override_settings(ACTIVITY_BACKFILL_DAYS=3)
    def test_second_day_500_keeps_first_day(self):
        remote = two_people_remote()
        remote.updated_by = {
            ("acc-hong", "2026/12/14"): [raw_issue(901, NOW - timedelta(days=3))],
            ("acc-hong", "2026/12/15"): [raw_issue(902, NOW - timedelta(days=2))],
        }
        remote.failing = {("acc-kim", "2026/12/15")}
        jira = run_cycle(remote)
        self.assertEqual((jira.kind, jira.status), ("full", "failed"))
        self.assertEqual(jira.error, "HTTP 500 POST /rest/api/3/search/jql")
        self.assertEqual(activity_rows(), {("acc-hong", 901, 10001, date(2026, 12, 14))})
        self.assertEqual(AccountDay.objects.filter(tool="jira", day=TODAY).count(), 2)
        remote.failing = set()
        run_full(remote)
        run_full(remote)
        self.assertEqual(Activity.objects.count(), 2)
        self.assertEqual(activity_rows(), {
            ("acc-hong", 901, 10001, date(2026, 12, 14)),
            ("acc-hong", 902, 10001, date(2026, 12, 15)),
        })

    @override_settings(ACTIVITY_BACKFILL_DAYS=3)
    def test_backoff_after_failure(self):
        make_run("jira", "incremental", "ok", NOW - timedelta(minutes=1))
        remote = two_people_remote()
        remote.failing = {("acc-kim", "2026/12/15")}
        self.assertEqual(run_cycle(remote).status, "failed")
        retry = two_people_remote()
        jira = run_cycle(retry, NOW + timedelta(seconds=20))
        self.assertEqual((jira.kind, jira.status), ("incremental", "ok"))
        self.assertEqual(retry.updated_by_calls(), [])

    def test_account_day_written_with_assignable(self):
        run_full(FullRemote())
        self.assertEqual(
            set(AccountDay.objects.filter(tool="jira", day=TODAY).values_list("user_key", flat=True)),
            {"acc-hong", "acc-kim", "acc-lee"},
        )

    def test_no_account_day_when_assignable_fails(self):
        remote = FullRemote()
        remote.queue("/user/assignable/search", reply(500))
        with self.assertRaises(ApiCallError):
            run_full(remote)
        self.assertFalse(AccountDay.objects.filter(tool="jira").exists())

    @override_settings(ACTIVITY_BACKFILL_DAYS=3)
    def test_updated_by_records_calls(self):
        remote = two_people_remote()
        jira = run_cycle(remote)
        self.assertEqual(jira.status, "ok")
        self.assertEqual(len(remote.updated_by_calls()), 6)
        self.assertEqual(jira.api_calls, len(remote.requests))
        self.assertEqual(jira.api_calls, 11)
