from datetime import date

from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from usage.models import Activity, JiraIssue, JiraProject, SsSheet
from usage.tests.factories import make_account_days, make_activity, make_jira_user, make_workspace
from usage.tests.table_data import ALPHA, BETA, T1, T2, make_jira_table, make_ss_table
from usage.tests.test_api import ApiCase, Tier, person
from usage.tests.test_tool_summary import clear, grow

UNIT = "/api/usage/unit/"
DASHBOARD = "/api/usage/dashboard/"
LAST_7 = "&from=2026-12-11&to=2026-12-17"
UNIT_KEYS = {
    "id", "name", "tool", "kind", "parent", "period", "items", "people", "last_days", "persons", "outsiders",
    "children", "last_day", "last_persons", "owner", "progress", "created", "first_activity",
}
TREE_FIELDS = ("name", "people", "last_days", "children")


def unit_path(node_id, period=LAST_7):
    return f"{UNIT}?id={node_id}{period}"


def tree_nodes(nodes, parent=None):
    for node in nodes:
        if node["id"].count(":") == 1:
            yield node, parent
            yield from tree_nodes(node["children"], node)


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class JiraUnitTest(ApiCase):
    def setUp(self):
        super().setUp()
        make_jira_table()

    def test_space_participants(self):
        results = self.results(unit_path(f"j:{ALPHA}"))
        self.assertEqual(set(results), UNIT_KEYS)
        self.assertEqual(results["id"], f"j:{ALPHA}")
        self.assertEqual(results["name"], "Alpha")
        self.assertEqual(results["tool"], "jira")
        self.assertEqual(results["kind"], "space")
        self.assertIsNone(results["parent"])
        self.assertEqual(results["period"], {"from": "2026-12-11", "to": "2026-12-17", "days": 7})
        self.assertEqual(results["items"], 2)
        self.assertEqual(results["people"], 3)
        self.assertEqual(results["last_days"], 0)
        self.assertEqual(results["outsiders"], 1)
        self.assertEqual(results["persons"], [
            {"name": "user A", "email": "a@x.test", "count": 1, "last": "2026-12-15", "listed": True},
            {"name": "user D", "email": "d@x.test", "count": 1, "last": "2026-12-16", "listed": True},
        ])
        self.assertEqual([c["id"] for c in results["children"]], [f"j:{ALPHA}:done", f"j:{ALPHA}:indeterminate"])

    def test_matches_dashboard_tree_node(self):
        tree = self.results(DASHBOARD + "?" + LAST_7[1:])["tools"]["jira"]["tree"]
        space = tree[0]
        results = self.results(unit_path(space["id"]))
        self.assertEqual(results["items"], space["value"])
        for field in TREE_FIELDS:
            self.assertEqual(results[field], space[field])

    def test_ticket_in_two_spaces_counts_in_later_space(self):
        make_activity("jira", "C", date(2026, 12, 16), T1, BETA)
        alpha = self.results(unit_path(f"j:{ALPHA}"))
        beta = self.results(unit_path(f"j:{BETA}"))
        self.assertEqual((alpha["items"], alpha["people"], alpha["outsiders"]), (1, 2, 1))
        self.assertEqual([p["name"] for p in alpha["persons"]], ["user D"])
        self.assertEqual((beta["items"], beta["people"], beta["outsiders"]), (1, 2, 0))
        self.assertEqual([(p["name"], p["count"], p["last"]) for p in beta["persons"]], [
            ("user A", 1, "2026-12-15"), ("user C", 1, "2026-12-16"),
        ])

    def test_persons_sorted_by_count_then_name(self):
        make_activity("jira", "D", date(2026, 12, 14), 7, ALPHA)
        results = self.results(unit_path(f"j:{ALPHA}"))
        self.assertEqual([(p["name"], p["count"]) for p in results["persons"]], [("user D", 2), ("user A", 1)])

    def test_accounts_with_same_email_merge(self):
        make_jira_user("A2", "user A second", email="A@x.test")
        make_activity("jira", "A2", date(2026, 12, 16), 8, ALPHA)
        results = self.results(f"{UNIT}?id=j:{ALPHA}")
        self.assertEqual(results["period"]["days"], 30)
        self.assertEqual(results["persons"][0], {
            "name": "user A", "email": "a@x.test", "count": 2, "last": "2026-12-16", "listed": True,
        })

    def test_alive_space_without_activity_is_empty(self):
        results = self.results(unit_path(f"j:{BETA}"))
        self.assertEqual(results["name"], "Beta")
        self.assertEqual(
            (results["items"], results["people"], results["last_days"], results["persons"], results["outsiders"],
             results["children"]),
            (0, 0, None, [], 0, []),
        )

    def test_deleted_space_with_activity_is_shown(self):
        JiraProject.objects.create(id=103, key="GONE", name="Gone", is_deleted=True)
        make_activity("jira", "A", date(2026, 12, 14), 4, 103)
        self.assertEqual(self.results(unit_path("j:103"))["name"], "Gone (삭제됨)")

    def test_unknown_units_are_404(self):
        JiraProject.objects.create(id=104, key="OLD", name="Old", is_deleted=True)
        for node_id in ("x:1", "j:999", "j:104", "w:999", "s:999", "j:abc", "j:other", "s:other", f"j:{ALPHA}:done",
                        "j:1234567890123456789012", ""):
            with self.subTest(node_id=node_id):
                response = self.get(unit_path(node_id))
                self.assertEqual(response.status_code, 404)
                body = response.json()
                self.assertEqual(body["code"], "UNIT_NOT_FOUND")
                self.assertEqual(body["code_no"], 40403)
        self.assertEqual(self.get(UNIT + "?from=2026-12-11&to=2026-12-17").status_code, 404)

    def test_bad_period_is_400(self):
        response = self.get(unit_path(f"j:{ALPHA}", "&from=2026-12-10&to=2026-12-18"))
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["code"], "INVALID_PERIOD")

    def test_permissions(self):
        self.assertEqual(APIClient().get(unit_path(f"j:{ALPHA}")).status_code, 401)
        client = APIClient()
        client.force_authenticate(person("plain", Tier.USER))
        self.assertEqual(client.get(unit_path(f"j:{ALPHA}")).status_code, 403)


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class UnitLastActivityTest(ApiCase):
    def setUp(self):
        super().setUp()
        make_jira_table()

    def test_quiet_space_shows_last_day_people(self):
        JiraIssue.objects.filter(id=T2).update(project_id=BETA)
        Activity.objects.filter(item_id=T2).update(unit_id=BETA)
        results = self.results(unit_path(f"j:{ALPHA}", "&from=2026-12-16&to=2026-12-17"))
        self.assertEqual((results["items"], results["persons"]), (0, []))
        self.assertEqual(results["last_day"], "2026-12-15")
        self.assertEqual(results["last_persons"], [{"name": "user A", "email": "a@x.test", "count": 1}])

    def test_active_space_still_has_last_day(self):
        results = self.results(unit_path(f"j:{ALPHA}"))
        self.assertEqual(results["last_day"], "2026-12-17")
        self.assertEqual(results["last_persons"], [])

    def test_last_persons_merge_and_sort(self):
        make_jira_user("A2", "user A second", email="A@x.test")
        make_account_days("jira", [date(2026, 12, 11)], ["A2"])
        for user_key, item in (("A2", 8), ("A", 9), ("D", 10), ("C", 11), ("C", 12), ("E", 13)):
            make_activity("jira", user_key, date(2026, 12, 10), item, ALPHA)
        results = self.results(unit_path(f"j:{ALPHA}", "&from=2026-12-11&to=2026-12-11"))
        self.assertEqual(results["last_day"], "2026-12-10")
        self.assertEqual(results["last_persons"], [
            {"name": "user A", "email": "a@x.test", "count": 2},
            {"name": "user C", "email": "c@x.test", "count": 2},
        ])

    def test_never_active_space_has_null_last_day(self):
        results = self.results(unit_path(f"j:{BETA}"))
        self.assertEqual((results["last_day"], results["last_persons"]), (None, []))


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class SmartsheetUnitTest(ApiCase):
    def setUp(self):
        super().setUp()
        make_ss_table()

    def test_sheet_parent_is_workspace(self):
        results = self.results(unit_path("s:11"))
        self.assertEqual((results["tool"], results["kind"], results["name"]), ("smartsheet", "sheet", "S1"))
        self.assertEqual(results["parent"], {"id": "w:1", "name": "개발"})
        self.assertEqual((results["items"], results["people"], results["outsiders"]), (2, 2, 0))
        self.assertEqual(results["persons"], [
            {"name": "user a", "email": "a@x.test", "count": 2, "last": "2026-12-16", "listed": True},
            {"name": "user b", "email": "b@x.test", "count": 1, "last": "2026-12-16", "listed": True},
        ])
        self.assertEqual(self.results(unit_path("s:13"))["parent"], {"id": "w:other", "name": "기타"})

    def test_workspace_children_are_sheets(self):
        results = self.results(unit_path("w:2"))
        self.assertEqual((results["kind"], results["parent"]), ("workspace", None))
        self.assertEqual((results["items"], results["people"], results["outsiders"], results["persons"]),
                         (1, 1, 1, []))
        self.assertEqual([c["id"] for c in results["children"]], ["s:12"])
        self.assertEqual(self.results(unit_path("w:other"))["name"], "기타")

    def test_workspace_last_day_covers_its_sheets(self):
        results = self.results(unit_path("w:2", "&from=2026-12-11&to=2026-12-16"))
        self.assertEqual((results["items"], results["last_day"], results["last_persons"]), (0, None, []))
        make_activity("smartsheet", "b@x.test", date(2026, 12, 9), 141, 14)
        make_activity("smartsheet", "x@x.test", date(2026, 12, 9), 142, 14)
        results = self.results(unit_path("w:2", "&from=2026-12-11&to=2026-12-16"))
        self.assertEqual(results["last_day"], "2026-12-09")
        self.assertEqual(results["last_persons"], [{"name": "user b", "email": "b@x.test", "count": 1}])

    def test_quiet_sheet_and_workspace(self):
        sheet = self.results(unit_path("s:14"))
        self.assertEqual((sheet["name"], sheet["parent"], sheet["items"]), ("S4", {"id": "w:2", "name": "운영"}, 0))
        make_workspace(3, "빈 곳")
        self.assertEqual(self.results(unit_path("w:3"))["name"], "빈 곳")
        SsSheet.objects.filter(id=14).update(is_deleted=True)
        self.assertEqual(self.get(unit_path("s:14")).status_code, 404)

    def test_every_tree_node_matches(self):
        tree = self.results(DASHBOARD + "?" + LAST_7[1:])["tools"]["smartsheet"]["tree"]
        for node, parent in tree_nodes(tree):
            with self.subTest(node=node["id"]):
                results = self.results(unit_path(node["id"]))
                self.assertEqual(results["items"], node["value"])
                for field in TREE_FIELDS:
                    self.assertEqual(results[field], node[field])
                expected_parent = None if parent is None else {"id": parent["id"], "name": parent["name"]}
                self.assertEqual(results["parent"], expected_parent)


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class UnitQueryCountTest(ApiCase):
    def query_count(self, node_id, factor):
        clear()
        grow(factor)
        with CaptureQueriesContext(connection) as ctx:
            self.results(unit_path(node_id))
        return len(ctx.captured_queries)

    def test_query_count_fixed(self):
        self.get(unit_path("j:1"))
        for node_id in ("j:1000", "w:1", "s:1000"):
            with self.subTest(node_id=node_id):
                self.assertEqual(self.query_count(node_id, 10), self.query_count(node_id, 1))
