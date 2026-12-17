import copy
import re
from datetime import timedelta

from usage.models import JiraIssue, JiraProject, JiraUser
from usage.services import full_jira, runner
from usage.services.http import ApiCallError, Http
from usage.services.jira_api import JiraApi
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_issue, make_jira_user, make_project
from usage.tests.fake_remote import JIRA_BASE, NOW, FakeRemote, collect_settings, reply

THIRTY_DAYS_JQL = "updated >= -30d ORDER BY key ASC"
UPDATED_BY = re.compile(r'^issue in updatedBy\("([^"]+)", "-(\d+)d"\)$')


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
            return reply(200, {"issues": copy.deepcopy(self.search(json["jql"])), "isLast": True})
        raise AssertionError(f"예상 밖 요청 {method} {url}")

    def search(self, jql):
        if jql == THIRTY_DAYS_JQL:
            return self.issues_30d
        match = UPDATED_BY.match(jql)
        if match is None:
            raise AssertionError(f"예상 밖 JQL {jql}")
        return self.updated_by.get((match.group(1), int(match.group(2))), [])

    def updated_by_calls(self):
        calls = []
        for body in self.jql_requests():
            match = UPDATED_BY.match(body["jql"])
            if match:
                calls.append((match.group(1), int(match.group(2))))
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
class UpdatedByTests(PostgresTestCase):
    def test_targets_selected_by_activity(self):
        remote = FullRemote()
        remote.assignable_people["P02"] = [
            person("acc-lee"),
            person("acc-park"),
            person("acc-bot", account_type="app"),
            person("acc-quit", active=False),
        ]
        remote.issues_30d = [
            raw_issue(901, NOW - timedelta(days=1), assignee=person("acc-hong")),
            raw_issue(902, NOW - timedelta(days=10), reporter=person("acc-kim")),
        ]
        remote.updated_by = {
            ("acc-lee", 30): [raw_issue(903, NOW - timedelta(days=2))],
            ("acc-park", 30): [raw_issue(904, NOW - timedelta(days=20))],
        }
        run_full(remote)
        self.assertEqual(
            sorted(remote.updated_by_calls()),
            [("acc-kim", 7), ("acc-lee", 7), ("acc-lee", 30), ("acc-park", 30)],
        )
        self.assertEqual(len(remote.jql_requests()), 5)
        self.assertTrue(all(len(body["fields"]) == 7 for body in remote.jql_requests()))

    def test_editor_arrays_refilled_each_run(self):
        project = make_project("P01", project_id=10001)
        make_issue(950, project, NOW - timedelta(days=3), editors_7d=["acc-ghost"], editors_30d=["acc-ghost"])
        remote = FullRemote()
        remote.issues_30d = [raw_issue(950, NOW - timedelta(days=3))]
        remote.updated_by = {
            ("acc-lee", 30): [raw_issue(960, NOW - timedelta(days=2)), raw_issue(961, NOW - timedelta(days=20))],
            ("acc-lee", 7): [raw_issue(960, NOW - timedelta(days=2))],
            ("acc-kim", 30): [raw_issue(961, NOW - timedelta(days=20))],
        }
        run_full(remote)
        editors = {
            row["id"]: (row["editor_account_ids_7d"], row["editor_account_ids_30d"])
            for row in JiraIssue.objects.values("id", "editor_account_ids_7d", "editor_account_ids_30d")
        }
        self.assertEqual(editors[950], ([], []))
        self.assertEqual(editors[960], (["acc-lee"], ["acc-lee"]))
        self.assertEqual(editors[961], ([], ["acc-kim", "acc-lee"]))

        remote = FullRemote()
        remote.issues_30d = [raw_issue(950, NOW - timedelta(days=3))]
        remote.updated_by = {("acc-hong", 30): [raw_issue(950, NOW - timedelta(days=3))]}
        run_full(remote)
        editors = {
            row["id"]: (row["editor_account_ids_7d"], row["editor_account_ids_30d"])
            for row in JiraIssue.objects.values("id", "editor_account_ids_7d", "editor_account_ids_30d")
        }
        self.assertEqual(editors[950], ([], ["acc-hong"]))
        self.assertEqual(editors[960], ([], []))
        self.assertEqual(editors[961], ([], []))

    def test_updated_by_result_not_in_db_is_inserted(self):
        remote = FullRemote()
        remote.updated_by = {("acc-lee", 30): [raw_issue(970, NOW - timedelta(days=12), project=(10002, "P02"))]}
        run_full(remote)
        issue = JiraIssue.objects.get(id=970)
        self.assertEqual(issue.project_id, 10002)
        self.assertEqual(issue.editor_account_ids_30d, ["acc-lee"])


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
